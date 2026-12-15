'use client';

import { Copy } from 'lucide-react';
import { useId, useState } from 'react';
import type { FocusEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

/**
 * What to do before the real price shows: publish the app's contract from
 * Tellop's Stellar page, with the price service's address as its one value.
 * Shown while the contract is not published, and again after Stellar cleared
 * its test network (`cleared`), when the contract has to be published anew.
 *
 * Before the first publish, the price service's address is shown for copying,
 * inside the first step, which says to copy it. Its field is the kit's
 * text area, so the whole address shows on two or three lines at every width.
 * It comes from the app's list of outside contracts, read on the server and
 * handed down; it is never written in this file. `null` means that the list
 * could not be read.
 *
 * After a clearing the value is already filled in, so the card names only the
 * two steps that are left: the test account again, then the publish again.
 */
export function SetupGuide(props: { readonly locale: Locale; readonly serviceAddress: string | null; readonly cleared: boolean }) {
  const { locale, serviceAddress } = props;
  const fieldId = useId();
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);

  const copy = async () => {
    if (serviceAddress === null) return;
    try {
      await navigator.clipboard.writeText(serviceAddress);
      setCopied('yes');
    } catch {
      // A browser that does not allow copying is an ordinary state: the address stays on the page to select.
      setCopied('no');
    }
  };

  return (
    <Card className="watch-slip watch-guide">
      <CardHeader>
        <CardTitle>
          <h2>{t(props.cleared ? 'watch.clearedTitle' : 'watch.setupTitle', locale)}</h2>
        </CardTitle>
        <CardDescription>{t(props.cleared ? 'watch.clearedIntro' : 'watch.setupIntro', locale)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {props.cleared ? (
          <ol className="watch-guide-steps">
            <li>{t('watch.clearedStepAccount', locale)}</li>
            <li>{t('watch.clearedStepPublish', locale)}</li>
          </ol>
        ) : null}
        {!props.cleared && serviceAddress === null ? (
          <p className="watch-notice" role="status">
            {t('watch.serviceListUnreadable', locale)}
          </p>
        ) : null}
        {!props.cleared && serviceAddress !== null ? (
          <ol className="watch-guide-steps">
            <li>
              <span>{t('watch.setupStepCopy', locale)}</span>
              <Field>
                <FieldLabel htmlFor={fieldId}>{t('watch.serviceAddressLabel', locale)}</FieldLabel>
                <Textarea
                  className="watch-address"
                  id={fieldId}
                  onFocus={(event: FocusEvent<HTMLTextAreaElement>) => event.target.select()}
                  readOnly
                  rows={2}
                  spellCheck={false}
                  value={serviceAddress}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Button onClick={() => void copy()} variant="outline">
                  <Copy aria-hidden="true" data-icon="inline-start" />
                  {t('watch.copyAddress', locale)}
                </Button>
                <p aria-atomic="true" className="m-0 text-sm text-muted-foreground" role="status">
                  {copied === 'yes' ? t('watch.copied', locale) : null}
                  {copied === 'no' ? t('watch.copyFailed', locale) : null}
                </p>
              </div>
            </li>
            <li>{t('watch.setupStepPaste', locale)}</li>
            <li>{t('watch.setupStepPublish', locale)}</li>
          </ol>
        ) : null}
        <p className="watch-slip-note">{t(props.cleared ? 'watch.clearedServiceNote' : 'watch.serviceNote', locale)}</p>
      </CardContent>
    </Card>
  );
}
