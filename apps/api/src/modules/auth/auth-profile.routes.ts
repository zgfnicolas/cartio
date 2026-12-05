import {
  confirmPhotoRequestSchema,
  photoUploadRequestSchema,
  updateProfileRequestSchema,
} from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { createProfileController, type ProfileControllerDeps } from './auth-profile.controller.ts';
import { authUnavailable } from './auth.routes.ts';

export const profilePaths = {
  base: '/api/v1/me',
  profile: '/',
  photoUploadUrl: '/photo/upload-url',
  photo: '/photo',
} as const;

type ProfileRouterDeps = ProfileControllerDeps & { authenticate?: RequestHandler };

export function createProfileRouter(deps: ProfileRouterDeps): Router {
  const router = Router();
  const controller = createProfileController(deps);
  // docs/roles.md: todos los roles con sesión; RN-22: también sin el email verificado.
  const authenticate = deps.authenticate ?? authUnavailable;

  router.get(profilePaths.profile, authenticate, async (req, res) => {
    await controller.get(req.user?.id, res);
  });
  router.patch(profilePaths.profile, authenticate, async (req, res) => {
    await controller.update(req.user?.id, updateProfileRequestSchema.parse(req.body), res);
  });
  router.post(profilePaths.photoUploadUrl, authenticate, async (req, res) => {
    await controller.createPhotoUpload(req.user?.id, photoUploadRequestSchema.parse(req.body), res);
  });
  router.put(profilePaths.photo, authenticate, async (req, res) => {
    await controller.confirmPhoto(req.user?.id, confirmPhotoRequestSchema.parse(req.body), res);
  });
  router.delete(profilePaths.photo, authenticate, async (req, res) => {
    await controller.removePhoto(req.user?.id, res);
  });

  return router;
}
