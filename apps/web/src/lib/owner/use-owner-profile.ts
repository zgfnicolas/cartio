'use client';

import {
  confirmPhotoRequestSchema,
  imageContentTypeSchema,
  merchantImagesResponseSchema,
  merchantProfileResponseSchema,
  photoUploadRequestSchema,
  photoUploadResponseSchema,
  replaceOpeningHoursRequestSchema,
  updateMerchantProfileRequestSchema,
  type MerchantImageKind,
  type MerchantProfileResponse,
  type OpeningHours,
  type UpdateMerchantProfileRequest,
} from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { maxImageBytes } from '@/lib/images/prepare-image';
import { uploadToSignedUrl } from '@/lib/images/upload-to-signed-url';

export function useOwnerProfile(merchantId: string) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  const path = `/merchants/${encodeURIComponent(merchantId)}`;
  const queryKey = ['owner-profile', merchantId];
  const profile = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      client.get(`${path}/owner-profile`, {
        auth: true,
        response: merchantProfileResponseSchema,
        signal,
      }),
  });
  const update = useMutation({
    mutationFn: (patch: UpdateMerchantProfileRequest) =>
      client.patch(path, {
        auth: true,
        request: updateMerchantProfileRequestSchema,
        response: merchantProfileResponseSchema,
        body: patch,
      }),
    onSuccess: (data) => queryClient.setQueryData(queryKey, data),
  });
  const hours = useMutation({
    mutationFn: (openingHours: OpeningHours[]) =>
      client.put(`${path}/hours`, {
        auth: true,
        request: replaceOpeningHoursRequestSchema,
        response: merchantProfileResponseSchema,
        body: { openingHours },
      }),
    onSuccess: (data) => queryClient.setQueryData(queryKey, data),
  });
  const image = useMutation({
    mutationFn: async ({ file, kind }: { file: File; kind: MerchantImageKind }) => {
      const parsed = imageContentTypeSchema.safeParse(file.type);
      if (!parsed.success || file.size > maxImageBytes || file.size === 0) {
        throw new Error('Elegí una imagen JPG, PNG o WebP de hasta 2 MB.');
      }
      const imagePath = `${path}/images/${kind}`;
      const target = await client.post(`${imagePath}/upload-url`, {
        auth: true,
        body: { contentType: parsed.data },
        request: photoUploadRequestSchema,
        response: photoUploadResponseSchema,
      });
      await uploadToSignedUrl({
        uploadUrl: target.uploadUrl,
        blob: file,
        contentType: parsed.data,
      });
      return client.put(imagePath, {
        auth: true,
        body: { path: target.path },
        request: confirmPhotoRequestSchema,
        response: merchantImagesResponseSchema,
      });
    },
    onSuccess: (images) => {
      queryClient.setQueryData<MerchantProfileResponse>(queryKey, (current) =>
        current ? { ...current, ...images } : current,
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  return { profile, update, hours, image };
}
