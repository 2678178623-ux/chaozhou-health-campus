import numpy as np, wave, os, shutil

SR = 44100
rng = np.random.default_rng(20261224)

def white(n):
    return rng.standard_normal(n)

def t_axis(dur):
    return np.arange(int(SR * dur)) / SR

def band(x, lo=None, hi=None, order=2, pad=0.05):
    npad = int(SR * pad)
    xp = np.concatenate([x, np.zeros(npad)])
    n = len(xp)
    X = np.fft.rfft(xp)
    f = np.fft.rfftfreq(n, 1 / SR)
    H = np.ones_like(f)
    if lo:
        H *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    if hi:
        H *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(X * H, n)[:len(x)]

def place(buf, sig, t0, gain=1.0):
    i = int(t0 * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[:j - i] * gain

def norm(x, peak=0.92):
    return x * (peak / max(1e-9, np.max(np.abs(x))))

def write_wav(path, x):
    x = np.clip(x, -1, 1)
    d = (x * 32767).astype('<i2')
    w = wave.open(path, 'wb')
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(d.tobytes()); w.close()

def damped(t, f0, f1, glide, tau, phase0=0.0):
    f = f1 + (f0 - f1) * np.exp(-t / glide)
    ph = 2 * np.pi * np.cumsum(f) / SR + phase0
    return np.sin(ph) * np.exp(-t / tau)


def make_gatling():
    dur = 0.18
    t = t_axis(dur); n = len(t)
    y = np.zeros(n)
    # 1) 枪口爆震的尖锐高频裂响（N 波瞬态）
    crack = band(white(n) * np.exp(-t / 0.0045), lo=1500, hi=6500, order=2)
    y += 0.62 * crack
    # 2) 火药燃气的「砰」：主体中频
    body = band(white(n) * np.exp(-t / 0.034), lo=180, hi=1400, order=2)
    y += 1.05 * body
    # 2b) 爆音的明亮上沿
    bright = band(white(n) * np.exp(-t / 0.018), lo=1200, hi=4500, order=2)
    y += 0.30 * bright
    # 3) 低频膛压「咚」
    y += 0.8 * damped(t, 140, 56, 0.018, 0.028)
    # 4) 枪机/转管的机械声（开火后 ~40ms）
    tb = np.maximum(t - 0.040, 0) * (t > 0.040)
    clack = band(white(n) * np.exp(-tb / 0.0045) * (t > 0.040), lo=1500, hi=5200, order=2)
    y += 0.17 * clack
    ping = np.zeros(n)
    for f, a, tau, ph in [(1180, 0.05, 0.020, 0.0), (2240, 0.035, 0.016, 1.1), (3560, 0.022, 0.011, 2.3)]:
        ping += a * np.sin(2 * np.pi * f * tb + ph) * np.exp(-tb / tau) * (t > 0.040)
    y += ping
    # 5) 室外枪声尾音（地面/建筑反射）
    tail = band(white(n) * np.exp(-t / 0.060), lo=350, hi=2600, order=2)
    y += 0.10 * tail
    # 6) 早期地面反射
    d = int(0.009 * SR)
    refl = np.zeros(n); refl[d:] = y[:-d] * 0.14
    y += refl
    y = np.tanh(y * 1.45)
    y = norm(y, 0.93)
    k0 = int(0.001 * SR); y[:k0] *= np.linspace(0, 1, k0) ** 0.7
    k = int(0.006 * SR); y[-k:] *= np.linspace(1, 0, k)
    return y


def make_rocket():
    dur = 0.86
    t = t_axis(dur); n = len(t)
    y = np.zeros(n)
    # 1) 点火瞬间的爆响
    pop = band(white(n) * np.exp(-t / 0.009), lo=200, hi=3500, order=2)
    y += 0.55 * pop
    # 2) 发射筒/燃烧室的低频「通」一声
    y += 0.85 * damped(t, 108, 46, 0.028, 0.055)
    lowp = band(white(n) * np.exp(-t / 0.038), lo=60, hi=420, order=2)
    y += 0.55 * lowp

    def env(atk, dec):
        return np.clip(t / atk, 0, 1) * np.exp(-np.maximum(t - atk, 0) / dec)

    # 3) 尾焰的脉动（20–85Hz 随机抖动）
    fl = band(white(n), lo=22, hi=85, order=2)
    fl = fl / max(1e-9, np.std(fl))
    flutter = 1 + 0.36 * fl
    # 4) 三层尾焰噪声：低频轰鸣 / 中频喷流 / 高频嘶声
    roar = band(white(n) * env(0.018, 0.30) * flutter, lo=60, hi=650, order=2)
    y += 0.95 * roar
    hiss = band(white(n) * env(0.026, 0.33) * np.clip(flutter, 0.2, 2.0), lo=250, hi=1400, order=2)
    y += 0.5 * hiss
    sizz = band(white(n) * env(0.010, 0.16), lo=1600, hi=6000, order=2)
    y += 0.14 * sizz
    # 5) 固体发动机的下行啸叫
    fw = 430 + (790 - 430) * np.exp(-t / 0.11)
    whine = np.sin(2 * np.pi * np.cumsum(fw) / SR + 0.55 * np.sin(2 * np.pi * 36 * t)) * env(0.02, 0.22)
    y += 0.05 * whine
    y = np.tanh(y * 1.35)
    k = int(0.2 * SR); y[-k:] *= np.linspace(1, 0, k) ** 1.5
    y = norm(y, 0.9)
    k0 = int(0.0012 * SR); y[:k0] *= np.linspace(0, 1, k0) ** 0.7
    return y


def make_equip():
    """掏出武器：卡扣弹开 → 金属滑轨 / 液压上膛 → 锁定咔哒（约 0.66s）。"""
    dur = 0.66
    t = t_axis(dur); n = len(t)
    y = np.zeros(n)

    def click(t0, gain, hi, tau, ring):
        tb = np.maximum(t - t0, 0) * (t >= t0)
        burst = band(white(n) * np.exp(-tb / tau) * (t >= t0), lo=900, hi=hi, order=2)
        out = burst * gain
        for f, a, tk in ring:
            out += a * np.sin(2 * np.pi * f * tb + 0.7) * np.exp(-tb / tk) * (t >= t0)
        return out

    # 1) 卡扣解锁：短促金属「嗒」
    y += click(0.0, 0.55, 7000, 0.006, [(1650, 0.10, 0.018), (2950, 0.06, 0.012)])
    y += 0.55 * damped(t, 150, 70, 0.02, 0.045)
    # 2) 金属滑轨 / 液压推杆：「唰——」带一点上扬的伺服啸叫
    tb = np.maximum(t - 0.05, 0) * (t >= 0.05)
    slide_env = np.clip(tb / 0.03, 0, 1) * np.exp(-np.maximum(tb - 0.03, 0) / 0.13)
    slide = band(white(n) * slide_env, lo=1500, hi=5200, order=2)
    y += 0.34 * slide
    fw = 520 + 340 * np.clip(tb / 0.26, 0, 1)
    servo = np.sin(2 * np.pi * np.cumsum(fw) / SR) * slide_env
    y += 0.08 * servo
    # 3) 复位弹簧 / 卡榫锁定：「咔嚓」双响 + 低频落位
    y += click(0.27, 0.7, 8000, 0.005, [(1380, 0.12, 0.022), (2480, 0.08, 0.015), (3900, 0.04, 0.010)])
    y += 0.8 * damped(np.maximum(t - 0.27, 0) * (t >= 0.27), 132, 58, 0.02, 0.05)
    # 4) 余音：金属管身轻微共振
    tb2 = np.maximum(t - 0.29, 0) * (t >= 0.29)
    y += 0.05 * np.sin(2 * np.pi * 720 * tb2) * np.exp(-tb2 / 0.07) * (t >= 0.29)

    y = np.tanh(y * 1.25)
    k = int(0.08 * SR); y[-k:] *= np.linspace(1, 0, k) ** 1.6
    y = norm(y, 0.88)
    k0 = int(0.0008 * SR); y[:k0] *= np.linspace(0, 1, k0) ** 0.7
    return y


def make_collapse():
    dur = 2.7
    t = t_axis(dur); n = len(t)
    y = np.zeros(n)
    # 1) 命中的爆炸/冲击低频滚雷
    y += 1.0 * damped(t, 74, 34, 0.05, 0.32)
    y += 0.32 * damped(t, 148, 68, 0.05, 0.16)
    # 2) 爆轰噪声：近处高频爆裂 + 低频烟尘
    bright = band(white(n) * np.exp(-t / 0.085), lo=130, hi=6000, order=2)
    y += 0.85 * bright
    rumble = band(white(n) * np.exp(-t / 0.5), lo=35, hi=270, order=2)
    y += 0.58 * rumble

    # 3) 混凝土块崩落的低中频碎块（衰减共振）
    for _ in range(180):
        tt = float(np.clip(rng.gamma(1.6, 0.52), 0.025, dur - 0.35))
        amp = rng.uniform(0.12, 0.55) * np.exp(-tt / 1.05)
        f0 = rng.uniform(65, 520); tau = rng.uniform(0.025, 0.11)
        nn = int(tau * 6 * SR); tl = np.arange(nn) / SR
        fg = f0 * (0.75 + 0.25 * np.exp(-tl / 0.03))
        sig = np.sin(2 * np.pi * np.cumsum(fg) / SR + rng.uniform(0, 6.283)) * np.exp(-tl / tau) * amp
        sig += band(rng.standard_normal(nn), lo=f0 * 0.7, hi=f0 * 3.0, order=1) * np.exp(-tl / (tau * 0.7)) * amp * 0.6
        place(y, sig, tt)

    # 4) 砂石碎屑的高频「沙啦」颗粒
    for _ in range(560):
        tt = float(np.clip(rng.gamma(1.8, 0.48), 0.02, dur - 0.2))
        amp = rng.uniform(0.04, 0.26) * np.exp(-tt / 0.85)
        tau = rng.uniform(0.004, 0.016)
        nn = int(tau * 6 * SR); tl = np.arange(nn) / SR
        lo = rng.uniform(500, 2400); hi = lo * rng.uniform(1.8, 3.4)
        sig = band(rng.standard_normal(nn), lo=lo, hi=hi, order=1) * np.exp(-tl / tau) * amp
        place(y, sig, tt)

    # 5) 持续塌落的隆隆背景
    crumble = white(n) * np.clip(t / 0.08, 0, 1) * np.exp(-np.maximum(t - 0.08, 0) / 0.85)
    y += 0.5 * band(crumble, lo=180, hi=1900, order=2)
    # 6) 尘埃落定的沙沙尾音
    dust = white(n) * np.clip((t - 0.1) / 0.4, 0, 1) * np.exp(-np.maximum(t - 0.5, 0) / 0.7)
    y += 0.075 * band(dust, lo=2500, hi=7000, order=2)

    y = np.tanh(y * 1.2)
    k = int(0.5 * SR); y[-k:] *= np.linspace(1, 0, k) ** 1.4
    k0 = int(0.0015 * SR); y[:k0] *= np.linspace(0, 1, k0)
    return norm(y, 0.93)


if __name__ == '__main__':
    # 用法：在项目根目录执行 python scripts/make-campus-sfx.py（需要 numpy），可重复生成三个武器/建筑音效
    proj = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'media')
    for name, fn in [('campus-gatling.wav', make_gatling), ('campus-rocket.wav', make_rocket), ('campus-collapse.wav', make_collapse), ('campus-equip.wav', make_equip)]:
        p = os.path.join(proj, name)
        x = fn()
        write_wav(p, x)
        seg = len(x) // 10
        env = [float(np.sqrt(np.mean(x[i * seg:(i + 1) * seg] ** 2))) for i in range(10)]
        S = np.abs(np.fft.rfft(x)); fr = np.fft.rfftfreq(len(x), 1 / SR)
        cent = float((S * fr).sum() / max(1e-9, S.sum()))
        print(name, 'dur=%.3fs' % (len(x) / SR), 'peak=%.3f' % np.max(np.abs(x)), 'centroid=%.0fHz' % cent,
              'env', ['%.2f' % e for e in env], 'bytes', os.path.getsize(p))
