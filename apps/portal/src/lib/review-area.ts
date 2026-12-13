'use client';
import { usePathname } from 'next/navigation';

/**
 * The review pages serve two places: the reviewer portal (/reviewer/…) and Reviews in the teacher portal
 * (/teacher/reviews/…) for teachers an admin lets review. Links stay in whichever area the person is in.
 */
export function useReviewArea() {
  const teacher = (usePathname() ?? '').startsWith('/teacher/');
  return {
    teacher,
    home: teacher ? '/teacher/reviews' : '/reviewer/dashboard',
    courses: teacher ? '/teacher/reviews/courses' : '/reviewer/courses',
    questions: teacher ? '/teacher/reviews/questions' : '/reviewer/questions',
    course: (id: string) => (teacher ? `/teacher/reviews/courses/${id}` : `/reviewer/courses/${id}`),
  };
}

/** Pages where a teacher works as a reviewer: the API is told, so it shows the courses assigned to them */
export const isReviewingPath = (path: string) => path.startsWith('/teacher/reviews');
