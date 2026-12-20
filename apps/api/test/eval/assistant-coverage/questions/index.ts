import { categoryQuestions, scoreQuestions, typeQuestions } from './score-category-type.ts';
import { combinedQuestions, negationQuestions, superlativeQuestions } from './combined.ts';
import { dietaryQuestions } from './dietary.ts';
import { hoursQuestions, paymentQuestions, servicesQuestions } from './hours-services-payment.ts';
import { legacyQuestions } from './legacy.ts';
import { locationQuestions } from './location.ts';
import { priceQuestions } from './price.ts';
import type { CoverageQuestion } from '../types.ts';

export const coverageQuestions: readonly CoverageQuestion[] = [
  ...priceQuestions,
  ...locationQuestions,
  ...scoreQuestions,
  ...categoryQuestions,
  ...typeQuestions,
  ...dietaryQuestions,
  ...hoursQuestions,
  ...servicesQuestions,
  ...paymentQuestions,
  ...combinedQuestions,
  ...negationQuestions,
  ...superlativeQuestions,
  ...legacyQuestions,
];
