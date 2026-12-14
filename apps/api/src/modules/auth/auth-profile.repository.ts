import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { users } from '../../db/schema/index.ts';

// `photo_url` guarda la ruta del objeto que firmó la API, no una URL (RN-17, docs/sad.md).
const profileColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  emailVerifiedAt: users.emailVerifiedAt,
  photoPath: users.photoUrl,
};

const activeUser = (userId: string) => and(eq(users.id, userId), isNull(users.deactivatedAt));

function createProfileTransaction(db: Pick<Db, 'select' | 'update'>) {
  return {
    async lockActiveUser(userId: string) {
      const [user] = await db
        .select(profileColumns)
        .from(users)
        .where(activeUser(userId))
        .for('update');
      return user;
    },

    async setPhotoPath(userId: string, photoPath: string | null, updatedAt: Date) {
      const [user] = await db
        .update(users)
        .set({ photoUrl: photoPath, updatedAt })
        .where(activeUser(userId))
        .returning(profileColumns);
      return user;
    },
  };
}

export type ProfileTransaction = ReturnType<typeof createProfileTransaction>;

export function createProfileRepository(db: Db) {
  return {
    transaction<T>(operation: (tx: ProfileTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createProfileTransaction(tx)));
    },

    async findProfile(userId: string) {
      const [user] = await db.select(profileColumns).from(users).where(activeUser(userId));
      return user;
    },

    async updateName(userId: string, name: string, updatedAt: Date) {
      const [user] = await db
        .update(users)
        .set({ name, updatedAt })
        .where(activeUser(userId))
        .returning(profileColumns);
      return user;
    },
  };
}

export type ProfileRepository = ReturnType<typeof createProfileRepository>;
export type ProfileRecord = NonNullable<Awaited<ReturnType<ProfileRepository['findProfile']>>>;
