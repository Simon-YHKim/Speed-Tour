export const nearbyId = (id: string, seq: number) => `near/${id}/${seq}`;
export type NearbyData = { v: 1; kind: 'nearby'; venueId: string; visitId: number };

export function nearbyPath(url: string, known: (id: string) => boolean) {
  const match = /^rallyroadbook:\/\/venue\/([\w-]+)\?source=nearby$/.exec(url);
  return match && known(match[1]) ? `/venue/${match[1]}?source=nearby` : '/nearby';
}

export type Tap = { identifier: string; action: string; data: Record<string, unknown> };
export function createResponseHandler(defaultAction: string, known: (id: string) => boolean,
  claim: (identifier: string) => Promise<'opened' | 'duplicate' | 'missing'>,
  open: (venueId: string | null) => void) {
  const seen = new Set<string>();
  return async ({ identifier, action, data }: Tap) => {
    if (action !== defaultAction || (!identifier.startsWith('near/') && data.kind !== 'nearby')) return;
    const key = identifier + ':' + action;
    if (seen.has(key)) return;
    seen.add(key);
    try {
      const { v, kind, venueId, visitId } = data;
      if (Object.keys(data).length !== 4 || v !== 1 || kind !== 'nearby' || typeof venueId !== 'string'
        || !known(venueId) || typeof visitId !== 'number' || !Number.isSafeInteger(visitId) || visitId <= 0
        || identifier !== nearbyId(venueId, visitId)) {
        open(null);
        return;
      }
      const result = await claim(identifier);
      if (result !== 'duplicate') open(result === 'opened' ? venueId : null);
    } catch (error) {
      seen.delete(key);
      throw error;
    }
  };
}
