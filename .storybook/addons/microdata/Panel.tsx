/** @jsxRuntime automatic */
/** @jsxImportSource react */
/**
 * The microdata in the story's HTML, as a crawler reads it: every item, its
 * properties and the items inside it, redrawn as the story changes. Problems
 * are shown where they are. They are only ever shown: nothing here reports to
 * Storybook's test results.
 *
 * Reading and checking are `scripts/microdata/`, shared with
 * `npm run test:microdata`, less that command's rules about votes.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Badge, Button, EmptyTabContent } from 'storybook/internal/components';
import { useChannel, useStorybookApi, useStorybookState } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';
import { isItem, readMicrodata, shortName, type MicrodataItem, type MicrodataValue } from '../../../scripts/microdata/read';
import { SCHEMA_ORG_VERSION, typeName, validateItems, type ItemProblem } from '../../../scripts/microdata/validate';
import { HTML, LOCATE, PANEL_ID, READY, WATCH, type StoryHtml } from './events';

/** More top-level items than this start closed: a House vote has 431. */
const OPEN_LIMIT = 5;
const OPEN_DEPTH = 3;

const Bar = styled.div(({ theme }) => ({
  display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 16px',
  borderBottom: `1px solid ${theme.appBorderColor}`,
  a: { color: theme.color.secondary },
}));
const Problems = styled.ul(({ theme }) => ({
  listStyle: 'none', margin: 0, padding: '8px 16px', borderBottom: `1px solid ${theme.appBorderColor}`,
  li: { display: 'flex', alignItems: 'baseline', gap: 8, padding: '2px 0' },
}));
const Items = styled.div({ padding: '8px 16px', fontSize: 13, lineHeight: 1.5 });
const Details = styled.details(({ theme }) => ({
  position: 'relative',
  '&[data-top]': { contentVisibility: 'auto', containIntrinsicSize: 'auto 28px' },
  summary: { cursor: 'pointer', padding: '3px 56px 3px 0' },
  'summary:focus-visible': { outline: `2px solid ${theme.color.secondary}` },
}));
const Body = styled.div(({ theme }) => ({ marginLeft: 5, paddingLeft: 14, borderLeft: `1px solid ${theme.appBorderColor}` }));
const Type = styled.strong(({ theme }) => ({ fontFamily: theme.typography.fonts.mono }));
const Name = styled.span(({ theme }) => ({ fontFamily: theme.typography.fonts.mono, color: theme.color.secondary, overflowWrap: 'anywhere', marginRight: 4 }));
const Corner = styled.div({ position: 'absolute', top: 0, right: 0 });
const Muted = styled.span(({ theme }) => ({ color: theme.textMutedColor, overflowWrap: 'anywhere' }));
const Text = styled.span({ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' });
const Note = styled.div<{ severity: ItemProblem['severity'] }>(({ theme, severity }) => ({
  color: severity === 'error' ? theme.color.negativeText : theme.color.warningText,
  background: severity === 'error' ? theme.background.negative : theme.background.warning,
  padding: '1px 6px', margin: '2px 0', borderRadius: 3, width: 'fit-content',
}));

type Shared = { problems: Map<MicrodataItem, ItemProblem[]>; locate: (positions: number[]) => void; located: string };

/**
 * What tells one item from the next in a list: its name, or else the name of
 * the first item in it that has one, and its own first text.
 */
function label(item: MicrodataItem): string {
  const firstText = (values: MicrodataValue[] = []) => values.find((v): v is string => typeof v === 'string' && v !== '');
  const name = firstText(item.properties.name);
  if (name) return name;
  const values = Object.values(item.properties).flat();
  const inner = values.filter(isItem).map((i) => firstText(i.properties.name)).find(Boolean);
  return [inner, firstText(values)].filter(Boolean).join(' · ');
}

function LocateButton({ positions, shared, what }: { positions: number[]; shared: Shared; what: string }) {
  const on = shared.located === positions.join();
  return (
    <Button size="small" variant="ghost" ariaLabel={`${on ? 'Stop showing' : 'Show'} ${what} in the story`} aria-pressed={on}
      onClick={() => shared.locate(on ? [] : positions)}>
      {on ? 'Hide' : 'Show'}
    </Button>
  );
}

function Notes({ problems }: { problems: ItemProblem[] }) {
  return problems.map((p) => <Note key={p.message} severity={p.severity}>{p.message}</Note>);
}

function Value({ value, path, shared, prefix }: { value: MicrodataValue; path: MicrodataItem[]; shared: Shared; prefix: ReactNode }) {
  if (!isItem(value)) return <div>{prefix} {value ? <Text>{value}</Text> : <Muted>(empty)</Muted>}</div>;
  // An item can hold one it is itself inside of.
  if (path.includes(value)) return <div>{prefix} <Type>{typeName(value)}</Type> <Muted>(this same item, above)</Muted></div>;
  return <Item item={value} path={path} shared={shared} prefix={prefix} startOpen={path.length < OPEN_DEPTH} />;
}

function Item({ item, path, shared, prefix, startOpen }: {
  item: MicrodataItem; path: MicrodataItem[]; shared: Shared; prefix?: ReactNode; startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const problems = shared.problems.get(item) ?? [];
  const inside = [...path, item];
  return (
    <Details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-top={path.length ? undefined : ''}>
      <summary>
        {prefix} <Type>{typeName(item)}</Type>{' '}
        {!open && <Muted>{label(item)} </Muted>}
        {problems.length > 0 && <Badge status={problems.some((p) => p.severity === 'error') ? 'negative' : 'warning'}>{problems.length}</Badge>}
      </summary>
      {open && <Corner><LocateButton positions={[item.position]} shared={shared} what={typeName(item)} /></Corner>}
      {open && (
        <Body>
          <Notes problems={problems.filter((p) => !p.property)} />
          {item.id && <div><Muted>itemid</Muted> <Text>{item.id}</Text></div>}
          {Object.entries(item.properties).map(([iri, values]) => (
            <div key={iri}>
              {values.map((value, i) => (
                <Value key={i} value={value} path={inside} shared={shared} prefix={<Name>{shortName(iri)}</Name>} />
              ))}
              <Notes problems={problems.filter((p) => p.property === iri)} />
            </div>
          ))}
        </Body>
      )}
    </Details>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function CopyHtml({ html }: { html: string }) {
  const [result, setResult] = useState('');
  useEffect(() => setResult(''), [html]);
  const copy = () => navigator.clipboard.writeText(html).then(() => setResult('Copied'), () => setResult('Could not copy'));
  return <Button size="small" variant="outline" ariaLabel={false} onClick={copy}>{result || 'Copy HTML'}</Button>;
}

export function Panel() {
  // Storybook keeps a panel mounted, and calls it active, after another tab is
  // picked. The state read here re-renders this when either answer changes.
  const { storyId } = useStorybookState();
  const api = useStorybookApi();
  const active = api.getSelectedPanel() === PANEL_ID && api.getIsPanelShown();
  const [story, setStory] = useState<StoryHtml>();
  const [located, setLocated] = useState('');
  const emit = useChannel({
    [HTML]: (next: StoryHtml) => { setStory(next); setLocated(''); emit(LOCATE, []); },
    [READY]: () => { if (active) emit(WATCH, true); },
  }, [active]);

  useEffect(() => {
    if (!active) return;
    emit(WATCH, true);
    return () => { emit(LOCATE, []); emit(WATCH, false); setLocated(''); };
  }, [active, emit]);

  const { items, found, byItem, summary } = useMemo(() => {
    const items = story ? readMicrodata(story.html, story.url) : [];
    const found = validateItems(items);
    const byItem = new Map<MicrodataItem, ItemProblem[]>();
    const summary = new Map<string, { severity: ItemProblem['severity']; positions: number[] }>();
    for (const problem of found) {
      byItem.set(problem.item, [...(byItem.get(problem.item) ?? []), problem]);
      const same = summary.get(problem.message);
      if (same) same.positions.push(problem.item.position);
      else summary.set(problem.message, { severity: problem.severity, positions: [problem.item.position] });
    }
    return { items, found, byItem, summary };
  }, [story]);

  if (!story) return null;
  if (!items.length) {
    return <EmptyTabContent title="No microdata in this story" description="Add itemscope and itemtype to an element and it appears here." />;
  }

  const shared: Shared = {
    problems: byItem,
    located,
    locate: (positions) => { setLocated(positions.join()); emit(LOCATE, positions); },
  };
  return (
    <>
      <Bar>
        <span>{plural(items.length, 'item')}, {found.length ? plural(found.length, 'problem') : 'no problems'}</span>
        <Muted>schema.org {SCHEMA_ORG_VERSION}</Muted>
        <CopyHtml html={story.html} />
        <span>
          to paste into <a href="https://validator.schema.org/" target="_blank" rel="noreferrer">schema.org’s validator</a> or{' '}
          <a href="https://search.google.com/test/rich-results" target="_blank" rel="noreferrer">Google’s Rich Results Test</a>
        </span>
      </Bar>
      {summary.size > 0 && (
        <Problems aria-label="Problems">
          {[...summary].map(([message, { severity, positions }]) => (
            <li key={message}>
              <Note severity={severity}>{message}{positions.length > 1 && ` (×${positions.length})`}</Note>
              <LocateButton positions={positions} shared={shared} what="this problem" />
            </li>
          ))}
        </Problems>
      )}
      {/* Keyed by story, so what is open stays open through edits and resets with the next story. */}
      <Items key={storyId}>
        {items.map((item, i) => <Item key={i} item={item} path={[]} shared={shared} startOpen={items.length <= OPEN_LIMIT} />)}
      </Items>
    </>
  );
}
