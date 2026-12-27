'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { clampSlide, keyTarget, type Point, scroll, swipe, wheelPixels } from '@/domain/slides';
import { Dialog, useDialog } from '../site/dialog';
import { Icon } from '../site/icons';
import { Logo } from '../site/logo';
import { Menu } from '../site/menu';
import { PANELS } from './panels';

const COUNT = PANELS.length;

/** The photos come from the server as finished images, in the same order as the panels. */
export function Carousel({ photos }: { photos: ReactNode[] }) {
  const [{ current, previous }, setSlide] = useState({ current: 0, previous: -1 });
  const stage = useRef<HTMLDivElement>(null);
  const scrolled = useRef({ distance: 0, changedAt: -Infinity });
  const touch = useRef<Point>(undefined);
  const detailsTitle = useRef<HTMLHeadingElement>(null);
  const details = useDialog();

  // On a very short screen the page scrolls normally, so everything stays reachable.
  const fits = () => stage.current!.offsetHeight <= window.innerHeight + 1;

  const go = useCallback((choose: (current: number) => number) => {
    setSlide((old) => {
      const next = clampSlide(choose(old.current), COUNT);
      return next === old.current ? old : { current: next, previous: old.current };
    });
  }, []);

  useEffect(() => {
    // An open menu or dialog keeps its own keys and scrolling.
    const dialogOpen = () => document.querySelector('dialog[open]') !== null;

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || dialogOpen() || !fits()) return;
      event.preventDefault();
      const delta = wheelPixels(event.deltaY, event.deltaMode, window.innerHeight);
      const { state, step } = scroll(scrolled.current, delta, performance.now());
      scrolled.current = state;
      go((slide) => slide + step);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || dialogOpen() || !fits()) return;
      if (keyTarget(event.key, 0, COUNT) === undefined) return;
      event.preventDefault();
      go((slide) => keyTarget(event.key, slide, COUNT)!);
    };

    // React listens to wheels passively, which cannot stop the page from scrolling.
    const element = stage.current!;
    element.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => {
      element.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };
  }, [go]);

  const panel = PANELS[current]!;
  const following = PANELS[current + 1];
  const state = (index: number) =>
    index === current ? 'shown' : index === previous ? 'leaving' : '';

  return (
    <div
      className="stage"
      ref={stage}
      role="region"
      aria-roledescription="carousel"
      aria-label="What Lederlink does"
      onTouchStart={(event) => {
        // Two fingers zoom, they never change the slide.
        const { clientX, clientY } = event.touches[0]!;
        touch.current = event.touches.length === 1 ? { x: clientX, y: clientY } : undefined;
      }}
      onTouchEnd={(event) => {
        if (!touch.current || (event.target as Element).closest('dialog')) return;
        const { clientX, clientY } = event.changedTouches[0]!;
        const step = swipe(touch.current, { x: clientX, y: clientY }, !fits());
        go((slide) => slide + step);
      }}
    >
      <div className="stage-text">
        <Logo />
        <Link className="enquiry" href="/contact">
          Sourcing enquiry <Icon name="open" />
        </Link>
        {PANELS.map(({ title, summary, motto, photo }, index) => {
          const Title = index === 0 ? 'h1' : 'h2';
          return (
            <article
              key={photo}
              className={`slide ${state(index)}`}
              aria-hidden={index !== current}
            >
              <div className="circle" />
              <div className="slide-copy">
                <Title>
                  <span>{title[0]} </span>
                  <span>{title[1]}.</span>
                </Title>
                <p className="summary">{summary}</p>
                <p className="motto">{motto}</p>
              </div>
            </article>
          );
        })}
        <button className="explore" onClick={() => details.current?.showModal()}>
          {`More about ${panel.title.join(' ').toLowerCase()}`}
          <span>
            <Icon name="open" />
          </span>
        </button>
        <div className="stage-foot">
          <button className="cue" onClick={() => go((slide) => (slide + 1) % COUNT)}>
            <span>
              <Icon name="down" />
            </span>
            {following ? 'Scroll to explore' : 'Back to start'}
          </button>
          <p className="counter" aria-hidden="true">
            <b>{current + 1}</b>
            <i />
            {COUNT}
          </p>
        </div>
      </div>

      <div className="stage-photo">
        {photos.map((photo, index) => (
          <div
            key={PANELS[index]!.photo}
            className={`photo ${state(index)}`}
            aria-hidden={index !== current}
          >
            {photo}
          </div>
        ))}
        <div className="stage-top">
          <Link href="/connect">Client login</Link>
          <Menu />
        </div>
        <div className="dots" role="group" aria-label="Choose a slide">
          {PANELS.map(({ title, photo }, index) => (
            <button
              key={photo}
              aria-label={title.join(' ')}
              aria-current={index === current}
              onClick={() => go(() => index)}
            >
              <span />
            </button>
          ))}
        </div>
        <div className="arrows">
          <button
            aria-label="Previous slide"
            disabled={current === 0}
            onClick={() => go((slide) => slide - 1)}
          >
            <Icon name="left" />
          </button>
          <button
            aria-label="Next slide"
            disabled={!following}
            onClick={() => go((slide) => slide + 1)}
          >
            <Icon name="right" />
          </button>
        </div>
      </div>

      <p className="screen-reader" aria-live="polite">
        {`Slide ${current + 1} of ${COUNT}: ${panel.title.join(' ')}`}
      </p>

      <Dialog dialog={details} label={panel.title.join(' ')} className="details">
        <h2 ref={detailsTitle} tabIndex={-1}>
          {panel.title.join(' ')}
          <i>.</i>
        </h2>
        <p>
          <b>{panel.promise}.</b> {panel.detail}
        </p>
        <ul>
          {panel.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        {panel.photo === 'traceability' && (
          <Link className="button" href="/connect">
            About Lederlink Connect
          </Link>
        )}
        {following && (
          <button
            className="following"
            onClick={() => {
              flushSync(() => go((slide) => slide + 1));
              detailsTitle.current?.focus(); // read the new panel, also when this button is gone
            }}
          >
            Next: {following.title.join(' ')} <Icon name="right" />
          </button>
        )}
      </Dialog>
    </div>
  );
}
