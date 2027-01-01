// Datos estructurados de schema.org (#449).
import { MIN_REVIEWS_FOR_SCORE, type MerchantProfileResponse } from '@cartio/shared';

import { formatPriceRange, type MerchantType } from '@/lib/merchant-labels';
import { merchantPath } from '@/lib/routes';

import { absoluteUrl, SITE_DESCRIPTION, SITE_NAME } from './site';

const context = 'https://schema.org';

const businessTypes = {
  restaurant: 'Restaurant',
  cafe: 'CafeOrCoffeeShop',
  ice_cream_shop: 'IceCreamShop',
  fast_food: 'FastFoodRestaurant',
  bakery: 'Bakery',
} as const satisfies Record<MerchantType, string>;

// Mismo orden que `day_of_week`: 0 es domingo (docs/data_model.md).
const weekDays = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export function siteJsonLd() {
  const home = absoluteUrl('/');
  return {
    '@context': context,
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${home}#organization`,
        name: SITE_NAME,
        url: home,
        logo: absoluteUrl('/icons/icon-512.png'),
      },
      {
        '@type': 'WebSite',
        '@id': `${home}#website`,
        name: SITE_NAME,
        url: home,
        description: SITE_DESCRIPTION,
        inLanguage: 'es-AR',
        publisher: { '@id': `${home}#organization` },
      },
    ],
  };
}

export function merchantJsonLd(merchant: MerchantProfileResponse) {
  const url = absoluteUrl(merchantPath(merchant.slug));
  const links = Object.values(merchant.socialLinks);
  // RN-14: la Puntuación se publica recién desde el mínimo de reseñas.
  const hasScore = merchant.averageScore !== null && merchant.reviewCount >= MIN_REVIEWS_FOR_SCORE;

  return {
    '@context': context,
    '@type': businessTypes[merchant.typeSlug],
    '@id': url,
    url,
    name: merchant.name,
    ...(merchant.description ? { description: merchant.description } : {}),
    address: { '@type': 'PostalAddress', streetAddress: merchant.address, addressCountry: 'AR' },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: merchant.location.latitude,
      longitude: merchant.location.longitude,
    },
    ...(merchant.phone ? { telephone: merchant.phone } : {}),
    priceRange: formatPriceRange(merchant.priceRange),
    ...(merchant.coverUrl ? { image: merchant.coverUrl } : {}),
    ...(merchant.logoUrl ? { logo: merchant.logoUrl } : {}),
    ...(links.length > 0 ? { sameAs: links } : {}),
    openingHoursSpecification: merchant.openingHours.map(({ dayOfWeek, opensAt, closesAt }) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `${context}/${weekDays[dayOfWeek]}`,
      opens: opensAt,
      // 00:00 a 00:00 es abierto las 24 h.
      closes: opensAt === closesAt ? '23:59' : closesAt,
    })),
    ...(hasScore
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(merchant.averageScore!.toFixed(1)),
            reviewCount: merchant.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

export function faqJsonLd(faqs: readonly { question: string; answer: string }[]) {
  return {
    '@context': context,
    '@type': 'FAQPage',
    mainEntity: faqs.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };
}
