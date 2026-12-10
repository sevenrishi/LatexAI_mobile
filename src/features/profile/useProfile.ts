import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import {
  ConfirmImportPayload,
  Education,
  Project,
  ResumeImportDraft,
  SkillCategory,
  UserProfile,
  WorkExperience,
} from '../../types/user';

export type ProfileSection =
  | 'experience'
  | 'education'
  | 'skills'
  | 'certifications'
  | 'projects';

export const PROFILE_KEYS = {
  all: ['profile'] as const,
  detail: () => [...PROFILE_KEYS.all, 'detail'] as const,
  section: (sec: ProfileSection) => [...PROFILE_KEYS.all, 'section', sec] as const,
  importDraft: (importId: string) => [...PROFILE_KEYS.all, 'import', importId] as const,
};

/**
 * Converts backend flat SkillItem[] ({ id, name, category }) or mixed arrays
 * into mobile SkillCategory[] ({ category, skills: string[] }).
 */
export function normalizeSkillsToCategories(rawSkills: unknown): SkillCategory[] {
  if (!Array.isArray(rawSkills) || rawSkills.length === 0) {
    return [];
  }

  // Already grouped as SkillCategory[]
  if (rawSkills.every((item) => item && typeof item === 'object' && Array.isArray((item as any).skills))) {
    return rawSkills as SkillCategory[];
  }

  const grouped = new Map<string, string[]>();
  for (const item of rawSkills) {
    if (typeof item === 'string') {
      const cat = 'Other';
      const list = grouped.get(cat) || [];
      if (!list.includes(item)) list.push(item);
      grouped.set(cat, list);
    } else if (item && typeof item === 'object') {
      const obj = item as { name?: string; category?: string; skills?: string[] };
      if (Array.isArray(obj.skills)) {
        const cat = obj.category || 'Other';
        const list = grouped.get(cat) || [];
        for (const s of obj.skills) {
          if (s && !list.includes(s)) list.push(s);
        }
        grouped.set(cat, list);
      } else if (obj.name) {
        const cat = obj.category || 'Other';
        const list = grouped.get(cat) || [];
        if (!list.includes(obj.name)) list.push(obj.name);
        grouped.set(cat, list);
      }
    }
  }

  return Array.from(grouped.entries()).map(([category, skills]) => ({
    category,
    skills,
  }));
}

/**
 * Normalizes backend FullProfile response (flat contact fields, flat skills[],
 * completeness.percentage) into the mobile UserProfile shape.
 * Passes through already-normalized UserProfile objects unchanged.
 */
export function normalizeProfileResponse(raw: any): UserProfile {
  if (!raw || typeof raw !== 'object') {
    return raw;
  }

  const isAlreadyNormalized =
    Boolean(raw.contact) &&
    typeof raw.completenessPercent === 'number' &&
    (!Array.isArray(raw.skills) ||
      raw.skills.length === 0 ||
      Array.isArray(raw.skills[0]?.skills));

  if (isAlreadyNormalized) {
    return raw as UserProfile;
  }

  const contactSrc = raw.contact || {};
  const contact = {
    fullName: contactSrc.fullName ?? raw.fullName ?? '',
    email: contactSrc.email ?? raw.email ?? '',
    phone: contactSrc.phone ?? raw.phone ?? '',
    location: contactSrc.location ?? raw.location ?? '',
    headline: contactSrc.headline ?? raw.headline ?? '',
    website: contactSrc.website ?? raw.website ?? '',
    linkedin: contactSrc.linkedin ?? raw.linkedin ?? '',
    github: contactSrc.github ?? raw.github ?? '',
    customLinks: contactSrc.customLinks ?? raw.customLinks ?? [],
  };

  const experience: WorkExperience[] = Array.isArray(raw.experience)
    ? raw.experience.map((e: any) => ({
        ...e,
        title: e.title ?? e.position ?? '',
        position: e.position ?? e.title ?? '',
        current: Boolean(e.current ?? e.isCurrent),
        isCurrent: Boolean(e.isCurrent ?? e.current),
        bullets: Array.isArray(e.bullets) ? e.bullets : [],
      }))
    : [];

  const education: Education[] = Array.isArray(raw.education) ? raw.education : [];

  const projects: Project[] = Array.isArray(raw.projects)
    ? raw.projects.map((p: any) => ({
        ...p,
        title: p.title ?? p.name ?? '',
        name: p.name ?? p.title ?? '',
        techStack: p.techStack ?? p.technologies ?? [],
        technologies: p.technologies ?? p.techStack ?? [],
      }))
    : [];

  const certifications = Array.isArray(raw.certifications) ? raw.certifications : [];

  return {
    id: raw.id || '',
    userId: raw.userId || raw.id || '',
    contact,
    headline: raw.headline ?? contact.headline ?? '',
    summary: raw.summary ?? '',
    experience,
    education,
    skills: normalizeSkillsToCategories(raw.skills),
    certifications,
    projects,
    completenessPercent:
      typeof raw.completenessPercent === 'number'
        ? raw.completenessPercent
        : raw.completeness?.percentage ?? 0,
    updatedAt: raw.updatedAt,
  };
}

/**
 * Hook to fetch the full aggregated profile
 */
export function useProfile() {
  return useQuery({
    queryKey: PROFILE_KEYS.detail(),
    queryFn: async () => {
      const data = await api.get<any>('/profile');
      return normalizeProfileResponse(data);
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

/**
 * Hook to update root profile fields (contact info, links, summary)
 */
export function useUpdateProfileRoot() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: Partial<UserProfile> | Record<string, unknown>) => {
      const raw = payload as Record<string, any>;
      // Flatten nested `contact` object for backend PATCH /profile schema compatibility
      const flatPayload: Record<string, unknown> = { ...raw };
      if (raw.contact && typeof raw.contact === 'object') {
        const c = raw.contact;
        if (c.fullName !== undefined) flatPayload.fullName = c.fullName;
        if (c.headline !== undefined && flatPayload.headline === undefined) flatPayload.headline = c.headline;
        if (c.email !== undefined) flatPayload.email = c.email;
        if (c.phone !== undefined) flatPayload.phone = c.phone;
        if (c.location !== undefined) flatPayload.location = c.location;
        if (c.website !== undefined) flatPayload.website = c.website;
        if (c.linkedin !== undefined) flatPayload.linkedin = c.linkedin;
        if (c.github !== undefined) flatPayload.github = c.github;
        if (c.customLinks !== undefined) flatPayload.customLinks = c.customLinks;
        delete flatPayload.contact;
      }
      const res = await api.patch<any>('/profile', flatPayload);
      return normalizeProfileResponse(res);
    },
    onMutate: async (newProfileData) => {
      await queryClient.cancelQueries({ queryKey: PROFILE_KEYS.detail() });
      const previousProfile = queryClient.getQueryData<UserProfile>(PROFILE_KEYS.detail());

      if (previousProfile) {
        queryClient.setQueryData<UserProfile>(PROFILE_KEYS.detail(), {
          ...previousProfile,
          ...newProfileData,
          contact: {
            ...previousProfile.contact,
            ...((newProfileData as any).contact || {}),
          },
          updatedAt: new Date().toISOString(),
        });
      }

      return { previousProfile };
    },
    onError: (_err, _newProfileData, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(PROFILE_KEYS.detail(), context.previousProfile);
      }
    },
    onSuccess: (data) => {
      if (data) {
        queryClient.setQueryData(PROFILE_KEYS.detail(), data);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: PROFILE_KEYS.detail() });
    },
  });
}

/**
 * Hook to add a new item to a profile section (experience, education, certifications, projects)
 */
export function useCreateProfileItem<T = any>(section: ProfileSection) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (newItem: Omit<T, 'id'> | any) => {
      return api.post<T>(`/profile/${section}`, newItem);
    },
    onMutate: async (newItem) => {
      await queryClient.cancelQueries({ queryKey: PROFILE_KEYS.detail() });
      const previousProfile = queryClient.getQueryData<UserProfile>(PROFILE_KEYS.detail());

      if (previousProfile && Array.isArray((previousProfile as any)[section])) {
        const optimisticItem = {
          ...newItem,
          id: `temp_${Date.now()}`,
        };

        queryClient.setQueryData<UserProfile>(PROFILE_KEYS.detail(), {
          ...previousProfile,
          [section]: [...(previousProfile as any)[section], optimisticItem],
        });
      }

      return { previousProfile };
    },
    onError: (_err, _newItem, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(PROFILE_KEYS.detail(), context.previousProfile);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: PROFILE_KEYS.detail() });
    },
  });
}

/**
 * Hook to update an existing item in a profile section
 */
export function useUpdateProfileItem<T = any>(section: ProfileSection) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<T> | any }) => {
      return api.put<T>(`/profile/${section}/${id}`, data);
    },
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: PROFILE_KEYS.detail() });
      const previousProfile = queryClient.getQueryData<UserProfile>(PROFILE_KEYS.detail());

      if (previousProfile && Array.isArray((previousProfile as any)[section])) {
        const updatedList = (previousProfile as any)[section].map((item: any) =>
          item.id === id ? { ...item, ...data } : item
        );

        queryClient.setQueryData<UserProfile>(PROFILE_KEYS.detail(), {
          ...previousProfile,
          [section]: updatedList,
        });
      }

      return { previousProfile };
    },
    onError: (_err, _variables, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(PROFILE_KEYS.detail(), context.previousProfile);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: PROFILE_KEYS.detail() });
    },
  });
}

/**
 * Hook to delete an item from a profile section
 */
export function useDeleteProfileItem(section: ProfileSection) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return api.delete<{ success: boolean; id?: string }>(`/profile/${section}/${id}`);
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: PROFILE_KEYS.detail() });
      const previousProfile = queryClient.getQueryData<UserProfile>(PROFILE_KEYS.detail());

      if (previousProfile && Array.isArray((previousProfile as any)[section])) {
        const filteredList = (previousProfile as any)[section].filter(
          (item: any) => item.id !== id
        );

        queryClient.setQueryData<UserProfile>(PROFILE_KEYS.detail(), {
          ...previousProfile,
          [section]: filteredList,
        });
      }

      return { previousProfile };
    },
    onError: (_err, _id, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(PROFILE_KEYS.detail(), context.previousProfile);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: PROFILE_KEYS.detail() });
    },
  });
}

/**
 * Hook to reorder items in a section
 */
export function useReorderProfileSection(section: ProfileSection) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (orderedIds: string[]) => {
      return api.patch<any>(`/profile/${section}/reorder`, { orderedIds });
    },
    onMutate: async (orderedIds) => {
      await queryClient.cancelQueries({ queryKey: PROFILE_KEYS.detail() });
      const previousProfile = queryClient.getQueryData<UserProfile>(PROFILE_KEYS.detail());

      if (previousProfile && Array.isArray((previousProfile as any)[section])) {
        const currentItems: any[] = (previousProfile as any)[section];
        const itemMap = new Map(currentItems.map((item) => [item.id, item]));
        const reordered = orderedIds
          .map((id) => itemMap.get(id))
          .filter(Boolean) as any[];

        // Append any items that were not in orderedIds to avoid accidental loss
        currentItems.forEach((item) => {
          if (!orderedIds.includes(item.id)) {
            reordered.push(item);
          }
        });

        queryClient.setQueryData<UserProfile>(PROFILE_KEYS.detail(), {
          ...previousProfile,
          [section]: reordered,
        });
      }

      return { previousProfile };
    },
    onError: (_err, _variables, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(PROFILE_KEYS.detail(), context.previousProfile);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: PROFILE_KEYS.detail() });
    },
  });
}

/**
 * Hook to bulk add skills
 */
export function useBulkAddSkills() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (skills: (string | { name: string; category?: string })[]) => {
      const res = await api.post<any>('/profile/skills/bulk', { skills });
      return normalizeSkillsToCategories(res?.skills ?? res);
    },
    onSuccess: (updatedSkills) => {
      const currentProfile = queryClient.getQueryData<UserProfile>(PROFILE_KEYS.detail());
      if (currentProfile) {
        queryClient.setQueryData<UserProfile>(PROFILE_KEYS.detail(), {
          ...currentProfile,
          skills: updatedSkills,
        });
      }
      queryClient.invalidateQueries({ queryKey: PROFILE_KEYS.detail() });
    },
  });
}

/**
 * Hook to update all skills categories
 */
export function useUpdateSkillsCategories() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (skills: SkillCategory[]) => {
      // Flatten SkillCategory[] into backend SkillItem[] ({ name, category })
      const flatSkills = skills.flatMap((cat) =>
        (cat.skills || []).map((name) => ({
          name,
          category: cat.category || 'Other',
        }))
      );
      const res = await api.patch<any>('/profile', { skills: flatSkills });
      return normalizeProfileResponse(res);
    },
    onMutate: async (skills) => {
      await queryClient.cancelQueries({ queryKey: PROFILE_KEYS.detail() });
      const previousProfile = queryClient.getQueryData<UserProfile>(PROFILE_KEYS.detail());

      if (previousProfile) {
        queryClient.setQueryData<UserProfile>(PROFILE_KEYS.detail(), {
          ...previousProfile,
          skills,
        });
      }

      return { previousProfile };
    },
    onError: (_err, _variables, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(PROFILE_KEYS.detail(), context.previousProfile);
      }
    },
    onSuccess: (data) => {
      if (data) {
        queryClient.setQueryData(PROFILE_KEYS.detail(), data);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: PROFILE_KEYS.detail() });
    },
  });
}

/**
 * Hook to upload and import a resume
 */
export function useImportResume() {
  return useMutation({
    mutationFn: async (formData: FormData) => {
      return api.upload<ResumeImportDraft>('/profile/import-resume', formData);
    },
  });
}

/**
 * Hook to confirm an imported resume draft with merge or replace strategy
 */
export function useConfirmImportResume() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      importId,
      payload,
    }: {
      importId: string;
      payload: ConfirmImportPayload;
    }) => {
      const res = await api.post<any>(
        `/profile/import-resume/${importId}/confirm`,
        payload
      );
      return normalizeProfileResponse(res);
    },
    onSuccess: (updatedProfile) => {
      queryClient.setQueryData(PROFILE_KEYS.detail(), updatedProfile);
      queryClient.invalidateQueries({ queryKey: PROFILE_KEYS.detail() });
    },
  });
}

/**
 * Hook to discard a resume import draft
 */
export function useDiscardImportResume() {
  return useMutation({
    mutationFn: async (importId: string) => {
      return api.delete<{ success: boolean }>(`/profile/import-resume/${importId}`);
    },
  });
}
