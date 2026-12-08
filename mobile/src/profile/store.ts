// The kit has no profile table. The driver card lives in its own key-value database (expo-sqlite/kv-store),
// like the onboarding flag, so the kit schema stays untouched (DECISIONS 26.12.08 09:17).

export const vehicleKinds = ['hatchback', 'sedan', 'coupe', 'wagon', 'suv', 'roadster', 'motorcycle'] as const;
export const drivetrains = ['FF', 'FR', 'MR', 'RR', '4WD'] as const;
export const gearboxes = ['MT', 'AT', 'DCT'] as const;
export type VehicleKind = typeof vehicleKinds[number];
export type Drivetrain = typeof drivetrains[number];
export type Gearbox = typeof gearboxes[number];

export type Vehicle = { id: string; name: string; kind: VehicleKind; drive: Drivetrain | null; gearbox: Gearbox | null };
export type Profile = { nickname: string; vehicles: Vehicle[]; primaryId: string | null };
/** The car a journal was driven with, copied at start so renaming or removing a car keeps old journals readable. */
export type SessionVehicle = Pick<Vehicle, 'id' | 'name' | 'kind'>;

export const kindLabel: Record<VehicleKind, string> = {
  hatchback: '해치백', sedan: '세단', coupe: '쿠페', wagon: '왜건', suv: 'SUV', roadster: '로드스터', motorcycle: '모터사이클',
};
export const gearboxLabel: Record<Gearbox, string> = { MT: '수동', AT: '자동', DCT: 'DCT' };
export const limits = { nickname: 16, vehicleName: 24, vehicles: 8 };
export const emptyProfile = (): Profile => ({ nickname: '', vehicles: [], primaryId: null });

const profileKey = 'profile.v1';
const sessionKey = (sessionId: string) => `profile.session.${sessionId}`;

function getStore() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Load inside the operation so a missing native module reaches the UI error path.
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).Storage;
}

const oneOf = <T extends string>(values: readonly T[], value: unknown): T | null =>
  values.includes(value as T) ? value as T : null;
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';

function toVehicle(raw: unknown): Vehicle | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const kind = oneOf(vehicleKinds, value.kind);
  const name = text(value.name, limits.vehicleName);
  if (typeof value.id !== 'string' || !value.id || !kind || !name) return null;
  return { id: value.id, name, kind, drive: kind === 'motorcycle' ? null : oneOf(drivetrains, value.drive),
    gearbox: oneOf(gearboxes, value.gearbox) };
}

/** Reads defensively: a damaged or older value becomes an empty card instead of an error screen. */
export function parseProfile(raw: string | null): Profile {
  if (!raw) return emptyProfile();
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const vehicles = (Array.isArray(value.vehicles) ? value.vehicles : []).map(toVehicle)
      .filter((v): v is Vehicle => v !== null).slice(0, limits.vehicles);
    const primaryId = vehicles.some(v => v.id === value.primaryId) ? value.primaryId as string : vehicles[0]?.id ?? null;
    return { nickname: text(value.nickname, limits.nickname), vehicles, primaryId };
  } catch {
    return emptyProfile();
  }
}

// Every write goes through one queue and reads the stored value first, so two quick taps
// (save a name while a car is being removed) can never write over each other's change.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.catch(() => undefined);
  return run;
}

export async function readProfile() {
  return parseProfile(await getStore().getItemAsync(profileKey));
}

/** Applies `change` to the stored card, not to a screen's copy of it, and returns what was saved. */
export function updateProfile(change: (current: Profile) => Profile) {
  return serial(async () => {
    const clean = parseProfile(JSON.stringify(change(await readProfile())));
    await getStore().setItemAsync(profileKey, JSON.stringify(clean));
    return clean;
  });
}

export const newVehicleId = () => 'v-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

export function primaryVehicle(profile: Profile) {
  return profile.vehicles.find(v => v.id === profile.primaryId) ?? null;
}

export function vehicleSpec(vehicle: Pick<Vehicle, 'kind' | 'drive' | 'gearbox'>) {
  return [kindLabel[vehicle.kind], vehicle.drive, vehicle.gearbox && gearboxLabel[vehicle.gearbox]].filter(Boolean).join(' · ');
}

/** Copies the current main car onto a new journal. Without a car the journal simply has none. */
export function bindSessionVehicle(sessionId: string) {
  return serial(async () => {
    const store = getStore();
    if (await store.getItemAsync(sessionKey(sessionId))) return;
    const vehicle = primaryVehicle(await readProfile());
    if (vehicle) await store.setItemAsync(sessionKey(sessionId), sessionValue(vehicle));
  });
}

const sessionValue = ({ id, name, kind }: SessionVehicle) => JSON.stringify({ id, name, kind });

export function setSessionVehicle(sessionId: string, vehicle: SessionVehicle) {
  return serial(() => getStore().setItemAsync(sessionKey(sessionId), sessionValue(vehicle)));
}

export async function readSessionVehicle(sessionId: string): Promise<SessionVehicle | null> {
  const raw = await getStore().getItemAsync(sessionKey(sessionId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const kind = oneOf(vehicleKinds, value.kind);
    const name = text(value.name, limits.vehicleName);
    return kind && name ? { id: typeof value.id === 'string' ? value.id : '', name, kind } : null;
  } catch {
    return null;
  }
}

export function clearSessionVehicle(sessionId: string) {
  return serial(async () => { await getStore().removeItemAsync(sessionKey(sessionId)); });
}
