import { ambiguityKindQuestions, relaxationQuestions } from './ambiguity-relaxation.ts';
import { categoryQuestions, scoreQuestions, typeQuestions } from './score-category-type.ts';
import { combinedQuestions, negationQuestions, superlativeQuestions } from './combined.ts';
import { dietaryQuestions } from './dietary.ts';
import { hoursQuestions, paymentQuestions, servicesQuestions } from './hours-services-payment.ts';
import { legacyQuestions } from './legacy.ts';
import { locationQuestions } from './location.ts';
import {
  noveltyQuestions,
  placeQuestions,
  popularityQuestions,
  rewardQuestions,
} from './loyalty-novelty-places.ts';
import { personalQuestions } from './personal.ts';
import { priceQuestions } from './price.ts';
import {
  aspectQuestions,
  mealTimeQuestions,
  occasionQuestions,
  spendQuestions,
  tagQuestions,
  waitQuestions,
} from './reviews.ts';
import {
  ambiguityQuestions,
  conversationQuestions,
  injectionQuestions,
  languageQuestions,
  merchantInfoQuestions,
  outOfScopeQuestions,
} from './skills.ts';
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
  ...aspectQuestions,
  ...tagQuestions,
  ...occasionQuestions,
  ...mealTimeQuestions,
  ...waitQuestions,
  ...spendQuestions,
  ...rewardQuestions,
  ...noveltyQuestions,
  ...popularityQuestions,
  ...placeQuestions,
  ...personalQuestions,
  ...languageQuestions,
  ...ambiguityQuestions,
  ...ambiguityKindQuestions,
  ...relaxationQuestions,
  ...conversationQuestions,
  ...outOfScopeQuestions,
  ...merchantInfoQuestions,
  ...injectionQuestions,
  ...legacyQuestions,
];
