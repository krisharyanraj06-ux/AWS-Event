import { FeedbackFormSection } from '../components/FeedbackFormSection';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function FeedbackPage() {
  useDocumentTitle('Event Feedback');
  return <FeedbackFormSection id="feedback-page" headingAs="h1" standalone />;
}
