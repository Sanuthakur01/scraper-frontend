import Link from 'next/link';
import type { CSSProperties } from 'react';
import { changeOf, changeWords, COURSE_COLORS, courseInitials, formatNumber, percent, periodQuery, sumCounts, type Change, type Period } from '@/lib/format';
import type { ApiState, Course, Summary } from '@/lib/types';
import { ArrowRightIcon, TrendIcon } from './Icons';
import { SectionError } from './PageParts';

const ARROWS: Record<Change['direction'], string> = { up: '▲', down: '▼', flat: '■' };

// How the number changed from the period before: "▲ 12%" in a green badge (▼ red when it fell, ■ the
// same), then "+38 vs yesterday". comparable: the server says the period before was fully collected (see
// changeOf). quiet: say nothing (instead of "no earlier data") when there is nothing to compare with.
export function Delta({
  current,
  previous,
  label,
  comparable = false,
  quiet = false,
}: {
  current: number;
  previous: number;
  label: string;
  comparable?: boolean;
  quiet?: boolean;
}) {
  const change = changeOf(current, previous, comparable);
  // A span (not a p) so it can also sit inside a clickable card, which is a button.
  if (!change) return quiet ? null : <span className="delta">No fully collected earlier period to compare with</span>;
  return (
    <span className="delta" title={`${formatNumber(previous)} ${label}`}>
      <span className={`delta-badge ${change.direction}`}>
        <span aria-hidden="true">{ARROWS[change.direction]}</span>
        {change.badge}
      </span>
      {change.direction === 'flat' ? `same as ${label}` : `${change.signed} vs ${label}`}
    </span>
  );
}

// ", up 12%, 38 more than yesterday" for a tile's label (its own label replaces what's inside it).
const said = (current: number, previous: number, label: string, comparable?: boolean) => {
  const words = changeWords(changeOf(current, previous, comparable), label);
  return words ? `, ${words}` : '';
};

interface Props {
  courses: Course[];
  state: ApiState<Summary>;
  period: Period;
  onCourse?: (course: Course) => void;
  onShowAll: () => void; // "All courses" was clicked: show every new job of the period
  onProductionSre: () => void;
}

// The headline numbers: all courses together (it filters the openings table), then one
// colour-coded card per course (its share of all new jobs, the change vs the previous period when it
// can be compared). Production Support and SRE share one card and one opening list.
export default function StatTiles({ courses, state, period, onShowAll, onCourse, onProductionSre }: Props) {
  const current = state.data?.current ?? {};
  // Until the numbers arrive (first load, or after the Filtered / Non-filtered switch): a dash, never 0.
  const shown = (n: number) => (state.data ? formatNumber(n) : '—');
  const previous = state.data?.previous ?? {};
  const comparable = state.data?.comparable ?? false;
  const total = sumCounts(current);

  return (
    <section className={`kpis ${state.loading ? 'is-loading' : ''}`} aria-label="New jobs per course">
      {state.error && <SectionError what="the numbers" error={state.error} onRetry={state.reload} />}
      <button
        type="button"
        className="kpi kpi-total"
        onClick={onShowAll}
        disabled={!state.data}
        aria-label={`All courses: ${shown(total)} new jobs, ${period.title.toLowerCase()}${state.data ? said(total, sumCounts(previous), period.previous, comparable) : ''}. Show them`}
      >
        <span className="kpi-top">
          <span className="kpi-badge" aria-hidden="true">
            <TrendIcon size={16} />
          </span>
          <span className="kpi-name">All courses</span>
          <span className="kpi-go" aria-hidden="true">
            <ArrowRightIcon size={16} />
          </span>
        </span>
        <span className="kpi-value">{shown(total)}</span>
        <span className="kpi-period">{period.title}</span>
        {state.data && <Delta current={total} previous={sumCounts(previous)} label={period.previous} comparable={comparable} quiet />}
      </button>
      {courses.map((course) => {
        const combined = course.id === 'production-support';
        const name = combined ? 'Production + SRE' : course.name;
        const count = combined ? state.data?.productionSre?.current ?? 0 : current[course.id] ?? 0;
        const before = combined ? state.data?.productionSre?.previous ?? 0 : previous[course.id] ?? 0;
        const props = {
          className: "kpi kpi-course",
          style: { '--course': COURSE_COLORS[course.id] } as CSSProperties,
          'aria-label': `${name}: ${formatNumber(count)} new jobs, ${percent(count, total)} of all${state.data ? said(count, before, period.previous, comparable) : ''}. ${combined || onCourse ? 'Show jobs' : 'Open the course page'}`,
        };
        const content = (
          <>
            <div className="kpi-top">
              <span className="kpi-badge" aria-hidden="true">
                {courseInitials(course.name)}
              </span>
              <span className="kpi-name">{name}</span>
              <span className="kpi-go" aria-hidden="true">
                <ArrowRightIcon size={16} />
              </span>
            </div>
            <p className="kpi-value">{shown(count)}</p>
            <div className="kpi-share">
              <span className="kpi-share-track" aria-hidden="true">
                <span style={{ width: total ? `${(count / total) * 100}%` : 0 }} />
              </span>
              {percent(count, total)} of all
            </div>
            {state.data && <Delta current={count} previous={before} label={period.previous} comparable={comparable} quiet />}
          </>
        );
        return combined ? (
          <button key={course.id} type="button" {...props} onClick={onProductionSre} disabled={!state.data}>{content}</button>
        ) : onCourse ? (
          <button key={course.id} type="button" {...props} onClick={() => onCourse(course)}>{content}</button>
        ) : (
          <Link key={course.id} {...props} href={`/course/${course.id}?${periodQuery(period)}`}>{content}</Link>
        );
      })}
    </section>
  );
}
