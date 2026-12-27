'use client';

import { useId, useState } from 'react';
import { euros, longDate, readNumber, wholeEuros, wholeNumber } from '@/domain/format';
import {
  compareWithIndia,
  COUNTRIES,
  type Country,
  landedCost,
  toCents,
} from '@/domain/landed-cost';
import type { SimProduct } from '@/server/duty-rates';

const MAX_COST = 100_000;
const MAX_QUANTITY = 1_000_000;

/** What the visitor typed, kept as text so a field can be empty while typing. */
type Values = { freight: string; price: string; prices: Partial<Record<Country, string>> };

const startValues = (product: SimProduct): Values => ({
  freight: product.defaultFreight.toString(),
  price: product.defaultPrice.toString(),
  prices: {}, // a country without its own cost uses the shared one
});

const readCost = (text: string) => readNumber(text, 0, MAX_COST);
const readUnits = (text: string) => {
  const units = readNumber(text, 1, MAX_QUANTITY);
  return Number.isInteger(units) ? units : undefined;
};

type FieldProps = {
  label: string;
  value: string;
  whole?: boolean;
  onChange: (text: string) => void;
};

function NumberField({ label, value, whole = false, onChange }: FieldProps) {
  const id = useId();
  const valid = (whole ? readUnits(value) : readCost(value)) !== undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        inputMode={whole ? 'numeric' : 'decimal'}
        min={whole ? 1 : 0}
        max={whole ? MAX_QUANTITY : MAX_COST}
        step={whole ? 1 : 0.01}
        value={value}
        aria-invalid={!valid}
        aria-describedby={valid ? undefined : `${id}-problem`}
        onChange={(event) => onChange(event.target.value)}
      />
      {!valid && (
        <p className="problem" id={`${id}-problem`}>
          {whole
            ? `Enter a whole number from 1 to ${wholeNumber(MAX_QUANTITY)}`
            : `Enter a cost from 0 to ${wholeNumber(MAX_COST)}`}
        </p>
      )}
    </div>
  );
}

type ResultProps = {
  rates: SimProduct['rates'];
  values: Values;
  quantity: string;
  sameCost: boolean;
  withDeal: boolean;
};

function Result({ rates, values, quantity, sameCost, withDeal }: ResultProps) {
  const units = readUnits(quantity);
  const freight = readCost(values.freight);
  const costs = rates.map(({ country, rateToday, rateWithDeal }) => ({
    country,
    production: readCost(sameCost ? values.price : (values.prices[country] ?? values.price)),
    dutyPercent: withDeal ? rateWithDeal : rateToday,
  }));

  const rows = costs.flatMap(({ country, production, dutyPercent }) =>
    production === undefined || freight === undefined
      ? []
      : landedCost({
          country,
          production: toCents(production),
          freight: toCents(freight),
          dutyPercent,
        }),
  );
  if (units === undefined || rows.length < costs.length) {
    return (
      <div className="answer" role="status">
        <h2>Complete the marked fields to see the comparison</h2>
      </div>
    );
  }

  const { perUnit, perOrder, sameAsIndia, belowIndia } = compareWithIndia(rows, units);
  const widest = Math.max(1, ...rows.map((row) => row.total));
  const width = (cents: number) => ({ width: `${(cents / widest) * 100}%` });
  const rounded = perOrder !== perUnit * units;

  return (
    <>
      <div className="answer" role="status">
        <h2>
          {perUnit === 0
            ? 'India and China land at the same cost'
            : `India lands ${euros(Math.abs(perUnit))} per unit ${perUnit > 0 ? 'below' : 'above'} China`}
        </h2>
      </div>
      <div className="breakdown">
        <p>
          {perUnit !== 0 &&
            `That is ${wholeEuros(Math.abs(perOrder))} on ${wholeNumber(units)} units${rounded ? ', with duty rounded once for the whole order' : ''}. `}
          {sameAsIndia.length > 0 && `Level with India: ${sameAsIndia.join(', ')}. `}
          {belowIndia.length > 0 && `Lower than India: ${belowIndia.join(', ')}.`}
        </p>
        <p className="key">
          <span className="production">Production</span>
          <span className="freight">Freight and insurance</span>
          <span className="duty">Import duty</span>
        </p>
        <ul className="bars">
          {rows.map(({ country, production, freight, duty, dutyPercent, total }) => (
            <li key={country}>
              <b>{country}</b>
              <div>
                <div className="track">
                  <i className="production" style={width(production)} />
                  <i className="freight" style={width(freight)} />
                  <i className="duty" style={width(duty)} />
                </div>
                <small>{`Duty ${dutyPercent}%, ${euros(duty)} per unit`}</small>
              </div>
              <b>{euros(total)}</b>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function Simulator({ products }: { products: [SimProduct, ...SimProduct[]] }) {
  const [product, setProduct] = useState(products[0]);
  const [values, setValues] = useState(() => startValues(products[0]));
  const [quantity, setQuantity] = useState('1000');
  const [sameCost, setSameCost] = useState(true);
  const [withDeal, setWithDeal] = useState(false);

  return (
    <>
      <div className="simulator">
        <form noValidate onSubmit={(event) => event.preventDefault()}>
          <label>
            Product
            <select
              value={product.id}
              onChange={(event) => {
                const chosen = products.find(({ id }) => id === Number(event.target.value))!;
                setProduct(chosen);
                setValues(startValues(chosen));
              }}
            >
              {products.map(({ id, name, customsCode }) => (
                <option key={id} value={id}>
                  {`${name} (HS ${customsCode.slice(0, 4)} ${customsCode.slice(4, 6)})`}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>Duty rates</legend>
            <div className="switch">
              <button type="button" aria-pressed={!withDeal} onClick={() => setWithDeal(false)}>
                Today
              </button>
              <button type="button" aria-pressed={withDeal} onClick={() => setWithDeal(true)}>
                With EU-India deal
              </button>
            </div>
          </fieldset>
          <NumberField label="Quantity" whole value={quantity} onChange={setQuantity} />
          <NumberField
            label="Freight and insurance per unit (€)"
            value={values.freight}
            onChange={(freight) => setValues({ ...values, freight })}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={sameCost}
              onChange={(event) => setSameCost(event.target.checked)}
            />
            Same production cost in every country
          </label>
          {sameCost ? (
            <NumberField
              label="Production cost per unit (€)"
              value={values.price}
              onChange={(price) => setValues({ ...values, price })}
            />
          ) : (
            COUNTRIES.map((country) => (
              <NumberField
                key={country}
                label={`${country}, cost per unit (€)`}
                value={values.prices[country] ?? values.price}
                onChange={(price) =>
                  setValues({ ...values, prices: { ...values.prices, [country]: price } })
                }
              />
            ))
          )}
        </form>
        <Result {...{ values, quantity, sameCost, withDeal }} rates={product.rates} />
      </div>

      <section className="sources">
        <h2>Where the duty rates come from</h2>
        <p className="note">
          &ldquo;Today&rdquo; is the rate for January 2027 in TARIC, the EU&rsquo;s official tariff
          database. Open the product code there to see it. &ldquo;With deal&rdquo; for India is
          based on press reports until the agreement is in force.
        </p>
        <div
          className="scroll"
          tabIndex={0}
          role="region"
          aria-label={`Duty rates for ${product.name}`}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">{product.name}</th>
                <th scope="col">Today</th>
                <th scope="col">With deal</th>
                <th scope="col">Checked</th>
                <th scope="col">Why this rate</th>
                <th scope="col">Links</th>
              </tr>
            </thead>
            <tbody>
              {product.rates.map(
                ({ country, rateToday, rateWithDeal, checkedOn, reason, sources }) => (
                  <tr key={country}>
                    <th scope="row">{country}</th>
                    <td data-label="Today">{rateToday}%</td>
                    <td data-label="With deal">{rateWithDeal}%</td>
                    <td data-label="Checked" className={checkedOn ? 'good' : 'warning'}>
                      {checkedOn ? longDate(checkedOn) : 'Changed, not checked yet'}
                    </td>
                    <td>{reason}</td>
                    <td>
                      {sources.map(({ name, url }) => (
                        <a key={url} href={url} target="_blank" rel="noopener">
                          {name}
                        </a>
                      ))}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
