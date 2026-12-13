import type { UserProfile } from '@prisma/client';

/**
 * Who reviews courses and questions. A reviewer account always does; a teacher does when an admin has switched on
 * "Can review courses" (canReview). Teachers keep their teacher portal and review from /teacher/reviews.
 */
export type Reviewing = Pick<UserProfile, 'role' | 'canReview'> & { actingAsReviewer?: boolean };

/** May review at all: a reviewer account, or a teacher with the switch on */
export const canReview = (u: Reviewing) => u.role === 'SUBJECT_REVIEWER' || (u.role === 'TEACHER' && !!u.canReview);

/**
 * Reviewing right now. Teachers have two hats: on /teacher/reviews the portal sends `X-Acting-As: reviewer`, so the
 * question bank shows the courses assigned to them for review instead of their own.
 */
export const reviewingNow = (u: Reviewing) => u.role === 'SUBJECT_REVIEWER' || (u.role === 'TEACHER' && !!u.canReview && !!u.actingAsReviewer);

/** Roles that can be picked as a course's reviewer, as a Prisma filter */
export const REVIEWER_WHERE = { OR: [{ role: 'SUBJECT_REVIEWER' as const }, { role: 'TEACHER' as const, canReview: true }] };
