import type { Metadata } from 'next';
import { saveDealNewsAction, saveRateAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { Seen } from '@/components/portal/seen';
import { shortDate } from '@/domain/format';
import { type DutyRate, listSimProducts } from '@/server/duty-rates';
import { requireUserWho } from '@/server/session';
import { dealNews, rateStamp } from '@/server/setup';
import { stamp } from '@/server/tokens';

export const metadata: Metadata = { title: 'Duty rates' };

const RateForm = ({ rate }: { rate: DutyRate }) => (
  <ActionForm action={saveRateAction.bind(null, rate.id)} button="Save rate" clear>
    <Seen value={rateStamp(rate)} />
    <label>
      Duty today, in %
      <input name="rateToday" inputMode="decimal" required defaultValue={rate.rateToday} />
    </label>
    <label>
      Duty with the EU-India agreement, in %
      <input name="rateWithDeal" inputMode="decimal" required defaultValue={rate.rateWithDeal} />
    </label>
    <label>
      Reason, shown on the website
      <textarea name="reason" rows={2} required maxLength={500} defaultValue={rate.reason} />
    </label>
    {[...rate.sources, { name: '', url: '' }].map((source, index) => (
      <fieldset key={index}>
        <legend>{source.name ? `Source ${index + 1}` : 'Another source (optional)'}</legend>
        <label>
          Name
          <input name="sourceName" maxLength={100} defaultValue={source.name} />
        </label>
        <label>
          Link
          <input name="sourceUrl" type="url" placeholder="https://" defaultValue={source.url} />
        </label>
      </fieldset>
    ))}
    <label className="checkbox">
      <input type="checkbox" name="checked" />
      <span>I have checked this rate against its sources today</span>
    </label>
  </ActionForm>
);

export default async function RatesPage() {
  await requireUserWho('changeSetup');
  const [products, news] = await Promise.all([listSimProducts(), dealNews()]);
  return (
    <>
      <h1>Duty rates</h1>
      <p className="sub">
        Used by the simulator on the public website. A changed rate is shown as not checked until
        you confirm that you checked it.
      </p>
      {products.map((product) => (
        <section className="panel" key={product.id}>
          <h2>{product.name}</h2>
          <p>Customs code {product.customsCode}</p>
          {product.rates.map((rate) => (
            <details key={rate.id}>
              <summary>
                <b>{rate.country}</b> {rate.rateToday}% today, {rate.rateWithDeal}% with the
                agreement.{' '}
                <span className={rate.checkedOn ? undefined : 'warning'}>
                  {rate.checkedOn ? `Checked ${shortDate(rate.checkedOn)}` : 'Not checked yet'}
                </span>
              </summary>
              <RateForm rate={rate} />
            </details>
          ))}
        </section>
      ))}
      <section className="panel">
        <h2>News about the EU-India agreement</h2>
        <ActionForm action={saveDealNewsAction} button="Save text" clear>
          <Seen value={stamp(news)} />
          <label>
            Text below the simulator
            <textarea name="text" rows={4} required maxLength={600} defaultValue={news} />
          </label>
        </ActionForm>
      </section>
    </>
  );
}
