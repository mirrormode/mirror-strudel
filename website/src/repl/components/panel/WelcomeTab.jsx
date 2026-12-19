import { useSettings } from '@src/settings.mjs';

const { BASE_URL } = import.meta.env;
const baseNoTrailing = BASE_URL.endsWith('/') ? BASE_URL.slice(0, -1) : BASE_URL;

export function WelcomeTab({ context }) {
  const { fontFamily } = useSettings();
  return (
    <div className="prose dark:prose-invert min-w-full py-4 font-sans px-4 text-sm" style={{ fontFamily }}>
      <h3>welcome</h3>
      <p>
        You have found <span className="underline">strudel</span>, a live coding platform to make dynamic music in the
        browser! It is handmade, free, open-source and made for beginners and experts alike. To get started:
        <br />
        <br />
        <span className="underline">1. hit play</span> - <span className="underline">2. change something</span> -{' '}
        <span className="underline">3. hit update</span>
        {/* <br />
        If you don't like what you hear, try <span className="underline">shuffle</span>! */}
      </p>
      <p>
        To get started, check out the{' '}
        <a href={`${baseNoTrailing}/workshop/getting-started/`} target="_blank">
          interactive tutorial
        </a>
        . Also feel free to join the{' '}
        <a href="https://discord.com/invite/HGEdXmRkzT" target="_blank">
          discord channel
        </a>{' '}
        to ask any questions, give feedback or just say hello.
      </p>
      <h3>about</h3>
      <p>
        Strudel is a JavaScript-based live coding language for making and exploring pattern-based music. Live coding a
        human-centric alternative to AI hype; strudel does <em>not</em> use generative AI or LLMs, our
        <a
          href="https://codeberg.org/uzu/strudel/src/branch/main/POLICY.md#post-ai-humane-policy-for-live-coding-development"
          _target="blank"
        >
          software development policy
        </a>{' '}
        forbids its use both in the source code and user interface. Strudel is for algorithmic music only in the sense
        that all hand-written knitting patterns, computer programs and other procedural artforms are algorithmic.
      </p>
      <p>
        Strudel is a member of the
        <a href="https://uzu.lurk.org/t/uzu-language-directory/6121" _target="blank">
          uzu family
        </a>
        , as a younger sibling of{' '}
        <a href="https://tidalcycles.org/" target="_blank">
          tidalcycles
        </a>
        . Strudel is handmade, free/open source software, with copyright owned by its{' '}
        <a href="https://codeberg.org/uzu/strudel/activity/contributors" target="_blank">
          contributors
        </a>
        . You can redistribute and/or modify it under the terms of the{' '}
        <a href="https://codeberg.org/uzu/strudel/src/branch/main/LICENSE" target="_blank">
          GNU Affero General Public License
        </a>
        . You can find the source code at{' '}
        <a href="https://codeberg.org/uzu/strudel" target="_blank">
          codeberg
        </a>
        . You can also find <a href="https://github.com/felixroos/dough-samples/blob/main/README.md">licensing info</a>{' '}
        for the default sound banks there. Please consider to{' '}
        <a href="https://opencollective.com/tidalcycles" target="_blank">
          support this project
        </a>{' '}
         to ensure ongoing development 💖
      </p>
    </div>
  );
}
