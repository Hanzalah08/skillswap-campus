interface PeerReference {
  id?: unknown;
  _id?: unknown;
  user?: PeerReference | null;
}

function toPeerId(value: unknown): string {
  if (value && typeof value === 'object' && '_id' in value) {
    const nestedId = (value as { _id?: unknown })._id;
    if (nestedId !== undefined && nestedId !== value) return toPeerId(nestedId);
  }
  return String(value ?? '').trim();
}

export function getPeerId(peer: PeerReference | null | undefined): string {
  const candidates = [peer?._id, peer?.id, peer?.user?._id, peer?.user?.id].map(toPeerId);
  return candidates.find((id) => /^[a-f\d]{24}$/i.test(id)) || candidates.find(Boolean) || '';
}

export function hasValidPeerId(peer: PeerReference | null | undefined): boolean {
  return /^[a-f\d]{24}$/i.test(getPeerId(peer));
}
