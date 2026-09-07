import { onValue, ref, type Database } from 'firebase/database';

export function readServerTimeOffset(db: Database): Promise<number> {
  // .info is SDK-maintained metadata. get() sends it to the database server,
  // which rejects the path; a one-shot listener reads the local info tree.
  return new Promise((resolve, reject) => {
    onValue(
      ref(db, '.info/serverTimeOffset'),
      (snapshot) => resolve(Number(snapshot.val() ?? 0)),
      reject,
      { onlyOnce: true },
    );
  });
}
