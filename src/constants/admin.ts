// The owner. Must match isOwner() in firestore.rules. Not a secret: the rules check the verified ID token, not this value.
export const ADMIN_UID = 'gxQzSuAVefQzDlIGMiKUKiSa6Xk1';

export const isOwnerUid = (uid?: string | null) => uid === ADMIN_UID;
