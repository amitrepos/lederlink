const CHECKS = [
  ['Measurements', 'Within 2 mm'],
  ['Stitching', '8 per inch, even'],
  ['Colour', 'Matches approved swatch'],
  ['Hardware', 'Zip and rivets tested'],
  ['Lining and logo', 'As specified'],
];

export function SampleReport() {
  return (
    <div className="report">
      <h3>Sample inspection report</h3>
      <p className="note">Example: city tote, cognac.</p>
      <table>
        <tbody>
          {CHECKS.map(([name, result]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{result}</td>
              <td className="good">Pass</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <b>Result: fit for purpose, released to ship</b>
      </p>
    </div>
  );
}
