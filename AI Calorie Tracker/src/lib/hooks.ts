import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, DEFAULT_PROFILE, type Entry, type Profile, type WeightEntry } from './db';
import { computeTargets, type TargetMath } from './targets';

export function useProfile(): Profile {
  return useLiveQuery(() => db.profile.get('me'), []) ?? DEFAULT_PROFILE;
}

export function useLatestWeight(): WeightEntry | undefined {
  return useLiveQuery(() => db.weights.orderBy('date').last(), []);
}

/** Targets use the latest logged weigh-in if there is one, else the profile weight. */
export function useTargets(): { profile: Profile; math: TargetMath; weightKg: number } {
  const profile = useProfile();
  const latest = useLatestWeight();
  const weightKg = latest?.kg ?? profile.weightKg;
  return { profile, math: computeTargets(profile, weightKg), weightKg };
}

export function useEntries(date: string): Entry[] {
  return (
    useLiveQuery(
      () => db.entries.where('date').equals(date).toArray().then((l) => l.sort((a, b) => a.time.localeCompare(b.time) || a.createdAt - b.createdAt)),
      [date],
    ) ?? []
  );
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}
