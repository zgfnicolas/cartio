import { z } from 'zod';

// Lo mismo que valida la base (ck_users_name_length): de 1 a 80 caracteres.
export const userNameSchema = z
  .string()
  .trim()
  .min(1)
  // El mensaje dice el límite: "Revisá el nombre" solo no explicaba qué estaba mal.
  .refine((name) => [...name].length <= 80, 'Usá 80 caracteres como máximo')
  .refine((name) => !name.includes('\0'), 'Revisá el nombre')
  .meta({ maxLength: 80 });

// RN-17: JPG, PNG o WebP. El tamaño lo limitan el bucket y la API después de la subida.
export const imageContentTypeSchema = z.enum(['image/jpeg', 'image/png', 'image/webp']);

// RN-22: el email no se edita, así que un campo de más se rechaza.
export const updateProfileRequestSchema = z.strictObject({ name: userNameSchema });

export const deactivateAccountRequestSchema = z.strictObject({
  currentPassword: z.string().min(1),
  reviews: z.enum(['keep', 'delete']),
});

export const photoUploadRequestSchema = z.strictObject({ contentType: imageContentTypeSchema });

export const photoUploadResponseSchema = z.strictObject({
  path: z.string().min(1),
  uploadUrl: z.url(),
  token: z.string().min(1),
});

export const confirmPhotoRequestSchema = z.strictObject({ path: z.string().min(1).max(200) });

export const profileResponseSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  role: z.enum(['customer', 'admin']),
  emailVerified: z.boolean(),
  // RN-46: cuenta de demo con el modo demo activo; la comparten varias personas.
  sharedAccount: z.boolean(),
  photoUrl: z.url().nullable(),
});

export type ImageContentType = z.infer<typeof imageContentTypeSchema>;
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;
export type DeactivateAccountRequest = z.infer<typeof deactivateAccountRequestSchema>;
export type PhotoUploadRequest = z.infer<typeof photoUploadRequestSchema>;
export type PhotoUploadResponse = z.infer<typeof photoUploadResponseSchema>;
export type ConfirmPhotoRequest = z.infer<typeof confirmPhotoRequestSchema>;
export type ProfileResponse = z.infer<typeof profileResponseSchema>;
