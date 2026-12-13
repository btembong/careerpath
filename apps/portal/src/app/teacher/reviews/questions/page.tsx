'use client';
import { QuestionBank } from '@/components/questions/QuestionBank';

/** Questions on the courses assigned to this teacher for review (the API is told they're reviewing) */
export default function TeacherReviewQuestions() {
  return <QuestionBank role="SUBJECT_REVIEWER" />;
}
