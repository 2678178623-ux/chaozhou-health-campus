// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { characterChoices } from '../src/mascot';
import { bindCharacterPicker, mountUI } from '../src/ui';

describe('opening character selection', () => {
  it('offers the school student plus the open mascot set and marks the saved choice', () => {
    document.body.innerHTML = '<div id="app"></div>';
    mountUI('naiwa');
    const choices = [...document.querySelectorAll<HTMLButtonElement>('[data-character]')];
    expect(choices.map(choice => choice.dataset.character)).toEqual(characterChoices.map(c => c.id));
    expect(choices.map(choice => choice.querySelector('strong')?.textContent))
      .toEqual(characterChoices.map(c => c.name));
    // student、小呆呆、饺子、奶娃、豆包、噜噜；奶娃为当前选中。
    expect(choices.map(choice => choice.getAttribute('aria-pressed')))
      .toEqual(['false', 'false', 'false', 'true', 'false', 'false']);
    const orangeHippo = document.querySelector<HTMLButtonElement>('[data-character="juzi"]')!;
    expect(orangeHippo.querySelector('strong')?.textContent).toBe('噜噜');
    expect(orangeHippo.querySelector('img')?.getAttribute('src')).toContain('/media/mascot-juzi.webp');
    // 西格玛基米、高泰明已从选角界面下线。
    expect(document.querySelector('[data-character="sigma-kimi"]')).toBeNull();
    expect(document.querySelector('[data-character="gaotaiming"]')).toBeNull();
    // 校服学生使用专属全身立绘。
    const studentImage = document.querySelector<HTMLImageElement>('[data-character="student"] img');
    expect(studentImage?.getAttribute('src')).toContain('/media/character-student.webp');
    expect(document.querySelector<HTMLButtonElement>('[data-action="begin-experience"]')?.textContent).toContain('开始探索校园');
    expect((document.querySelector('#character-start') as HTMLElement).hidden).toBe(false);
  });

  it('changes the selected character from the card, saves it, and passes it to the world boot callback', () => {
    document.body.innerHTML = '<div id="app"></div>';
    mountUI('student');
    const experience = document.querySelector<HTMLElement>('.experience')!;
    const selectedForPlay: string[] = [];
    bindCharacterPicker(experience, character => selectedForPlay.push(character));
    const card = experience.querySelector<HTMLButtonElement>('[data-character="naiwa"]')!;
    card.querySelector('img')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(card.classList.contains('is-selected')).toBe(true);
    expect(card.getAttribute('aria-pressed')).toBe('true');
    expect(experience.querySelector('[data-character="doubao"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(experience.dataset.playerCharacter).toBe('naiwa');
    expect(localStorage.getItem('chaozhou-campus-mascot')).toBe('naiwa');
    expect(selectedForPlay).toEqual(['naiwa']);
  });
});
