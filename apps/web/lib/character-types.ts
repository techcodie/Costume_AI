/** Character profile shapes and labels, safe for client components (no server imports). */
export interface Profile {
  characterId: string; ageText: string | null; gender: 'female' | 'male' | 'non_binary' | 'other' | null; roleNote: string | null;
  bio: string | null; tags: string[]; photoUrl: string | null; updatedAt: string | null; updatedBy: string;
}
export interface Actor { id: string; name: string; phone: string | null; email: string | null; agent: string | null }

export const GENDER_LABEL = { female: 'Female', male: 'Male', non_binary: 'Non-binary', other: 'Other' } as const;
