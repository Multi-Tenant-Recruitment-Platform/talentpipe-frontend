import { GlobalOutlined, MailOutlined, PhoneOutlined } from '@ant-design/icons';
import { websiteLabel, type CompanyFormValues } from '../../dashboard/companyProfile';
import { safeExternalUrl } from '../../utils/safeUrl';
import { DetailItem } from './DetailItem';
import { detailGrid } from '../ui/classes';

/**
 * How to reach the company: email, phone, website.
 *
 * <p>Every value that can be acted on is a link. A phone number a candidate
 * has to retype is a phone number that gets typed wrong.</p>
 */
export function ContactInformation({ values }: Readonly<{ values: CompanyFormValues }>) {
  return (
    <dl className={detailGrid}>
      <DetailItem
        icon={MailOutlined}
        label="Email"
        value={values.email}
        href={values.email ? `mailto:${values.email}` : undefined}
        testId="company-email"
      />
      <DetailItem
        icon={MailOutlined}
        label="HR / recruitment"
        value={values.hrEmail}
        href={values.hrEmail ? `mailto:${values.hrEmail}` : undefined}
        testId="company-hrEmail"
      />
      <DetailItem
        icon={PhoneOutlined}
        label="Phone"
        value={values.phone}
        // 'tel:' wants dialable characters only, but the separators stay in
        // the text — they are what makes a number readable.
        href={values.phone ? `tel:${values.phone.replace(/[^\d+]/g, '')}` : undefined}
        testId="company-phone"
      />
      <DetailItem
        icon={PhoneOutlined}
        label="Alternative phone"
        value={values.alternativePhone}
        href={
          values.alternativePhone
            ? `tel:${values.alternativePhone.replace(/[^\d+]/g, '')}`
            : undefined
        }
        testId="company-alternativePhone"
      />
      <DetailItem
        icon={GlobalOutlined}
        label="Website"
        // The scheme is what the browser needs, not what a person wants to read.
        value={values.website ? websiteLabel(values.website) : ''}
        href={safeExternalUrl(values.website)}
        external
        testId="company-website"
      />
    </dl>
  );
}
