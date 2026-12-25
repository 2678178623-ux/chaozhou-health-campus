// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from 'vitest';
import * as T from 'three';
import { createCampusFriends, friendDefs, friendGifts, FRIEND_RADIUS, type CampusFriends } from '../src/campus-friends';
import { walkPlaces } from '../src/walk-places';

const make = () => createCampusFriends(() => 0, true);

describe('campus friends social layer', () => {
  let friends: CampusFriends;
  beforeEach(() => {
    localStorage.clear();
    friends = make();
  });

  it('anchors every friend to an authored walk place with a distinct spot', () => {
    const spots = friends.spots();
    expect(spots).toHaveLength(friendDefs.length);
    expect(new Set(friends.list().map(f => f.id)).size).toBe(friendDefs.length);
    for (const def of friendDefs) {
      expect(walkPlaces.some(p => p.id === def.placeId), def.id).toBe(true);
      expect(def.aff).toBeGreaterThanOrEqual(1);
      expect(def.aff).toBeLessThanOrEqual(5);
      expect(def.prefer).toBeGreaterThanOrEqual(0);
      expect(def.prefer).toBeLessThan(friendGifts.length);
      expect(def.gifts).toHaveLength(friendGifts.length);
      expect(def.lines.length).toBeGreaterThanOrEqual(2);
    }
    for (const spot of spots) {
      const others = spots.filter(s => s.id !== spot.id);
      expect(others.every(s => Math.hypot(s.x - spot.x, s.z - spot.z) > 4), spot.id).toBe(true);
    }
  });

  it('shows only within reach and faces the player', () => {
    const [spot] = friends.spots();
    friends.group.visible = false;
    expect(friends.update(0, 0.016, null)).toBeNull();
    expect(friends.group.visible).toBe(false);

    const far = friends.update(0.1, 0.016, new T.Vector3(spot.x + 80, 0, spot.z));
    expect(far).toBeNull();
    expect(friends.group.visible).toBe(true);

    const near = friends.update(0.2, 0.016, new T.Vector3(spot.x + FRIEND_RADIUS * 0.5, 0, spot.z));
    expect(near?.id).toBe(spot.id);
    expect(near!.distance).toBeCloseTo(FRIEND_RADIUS * 0.5, 5);
    expect(near!.name).toBe(friendDefs.find(d => d.id === spot.id)!.name);
  });

  it('raises affection on first chat only, rotates lines and caps at five hearts', () => {
    const id = 'lv';
    const start = friends.get(id)!.aff;
    const first = friends.chat(id)!;
    expect(first.first).toBe(true);
    expect(first.aff).toBe(start + 1);
    expect(first.line).not.toContain('{me}');

    const second = friends.chat(id)!;
    expect(second.first).toBe(false);
    expect(second.leveled).toBe(false);
    expect(second.aff).toBe(start + 1);
    expect(second.line).not.toBe(first.line);

    const expectedLines = friendDefs.find(d => d.id === id)!.lines;
    for (let i = 0; i < 12; i++) {
      const result = friends.chat(id)!;
      expect(expectedLines.some(line => line.replace(/\{me\}/g, '同学') === result.line) || result.isFriend).toBe(true);
    }
  });

  it('gives +2 for the preferred gift and +1 otherwise, then refuses gifts at five hearts', () => {
    const id = 'chen';
    const def = friendDefs.find(d => d.id === id)!;
    const other = (def.prefer + 1) % friendGifts.length;
    const before = friends.get(id)!.aff;

    const ok = friends.give(id, other)!;
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.love).toBe(false);
      expect(ok.aff).toBe(Math.min(5, before + 1));
      expect(ok.gift).toBe(friendGifts[other].name);
    }

    const afterOther = friends.get(id)!.aff;
    const loved = friends.give(id, def.prefer)!;
    expect(loved.ok).toBe(true);
    if (loved.ok) {
      expect(loved.love).toBe(true);
      expect(loved.aff).toBe(Math.min(5, afterOther + 2));
    }

    // Keep gifting until the friendship is full.
    for (let i = 0; i < 4 && friends.get(id)!.aff < 5; i++) friends.give(id, def.prefer);
    const full = friends.get(id)!;
    expect(full.aff).toBe(5);
    expect(full.isFriend).toBe(true);
    expect(full.greeting).toBe(def.friend.replace(/\{me\}/g, '同学'));

    const refused = friends.give(id, 0)!;
    expect(refused).toEqual({ ok: false, reason: 'friend' });
    const later = friends.chat(id)!;
    expect(later.isFriend).toBe(true);
    expect(later.aff).toBe(5);
  });

  it('reports becameFriend exactly once when the last heart fills', () => {
    const id = 'wang'; // starts at 3 hearts, prefers chips
    const first = friends.give(id, 0)!;
    expect(first.ok && first.becameFriend).toBe(true);
    const view = friends.get(id)!;
    expect(view.aff).toBe(5);
    expect(view.isFriend).toBe(true);
    const again = friends.chat(id)!;
    expect(again.becameFriend).toBe(false);
    expect(again.leveled).toBe(false);
  });

  it('persists affection and friendship across reloads and resets cleanly', () => {
    friends.give('wang', 0);
    friends.chat('lv');
    const snapshot = Object.fromEntries(friends.list().map(f => [f.id, f.aff]));

    const reloaded = make();
    for (const f of reloaded.list()) expect(f.aff, f.id).toBe(snapshot[f.id]);
    expect(reloaded.get('wang')!.isFriend).toBe(true);

    reloaded.update(0, 0.016, new T.Vector3(0, 0, 0));
    reloaded.reset();
    expect(reloaded.update(0, 0.016, null)).toBeNull();
    expect(reloaded.group.visible).toBe(false);
    reloaded.dispose();
  });
});
