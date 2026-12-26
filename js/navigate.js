// Between pages, the picture of a project grows into its place, in browsers that can do that.
(() => {
  const nameOf = url => url && /^\/projects\/([^/]+)\//.exec(new URL(url).pathname)?.[1];
  function find(name) {
    const preview = document.querySelector('#project-preview.is-visible');
    if (preview) return preview;
    const shot = document.querySelector(`.featured-shot[href="/projects/${CSS.escape(name)}/"]`);
    const box = shot?.getBoundingClientRect();
    return box && box.bottom > 0 && box.top < window.innerHeight ? shot : null;
  }
  function mark(event, url) {
    const name = nameOf(url);
    // On a project page the picture has its name in the CSS.
    const node = event.viewTransition && name && document.querySelector('#project-list') && find(name);
    if (!node) return;
    node.style.viewTransitionName = 'project-shot';
    event.viewTransition.finished.finally(() => { node.style.viewTransitionName = ''; });
  }
  window.addEventListener('pageswap', event => mark(event, event.activation?.entry?.url));
  window.addEventListener('pagereveal', event => {
    mark(event, window.navigation?.activation?.from?.url);
    const transition = event.viewTransition;
    if (!transition) return;
    // The animation covers the page, so it steps aside as soon as someone wants to use it.
    const stop = new AbortController();
    const skip = () => { stop.abort(); transition.skipTransition(); };
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(type => window.addEventListener(type, skip, { passive: true, signal: stop.signal }));
    transition.ready.catch(() => { /* skipped */ });
    transition.finished.finally(() => stop.abort());
  });
})();
