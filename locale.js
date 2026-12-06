/* Shared interface language preference. Existing application data is untouched. */
(function (root) {
  'use strict';
  function detect(languages, language) {
    const list = languages && languages.length ? languages : [language || ''];
    return Array.from(list).some((value) => /^zh(?:-|$)/i.test(value)) ? 'zh' : 'en';
  }
  function current() {
    const saved = root.localStorage.getItem('lang');
    return saved === 'zh' || saved === 'zh-Hant' ? 'zh' : saved === 'en' ? 'en' : detect(root.navigator.languages, root.navigator.language);
  }
  function set(language) {
    const value = language === 'zh' ? 'zh' : 'en';
    root.localStorage.setItem('lang', value);
    root.document.documentElement.lang = value === 'zh' ? 'zh-Hant' : 'en';
    return value;
  }
  root.AQLocale = { detect, current, set };
})(window);

document.addEventListener('DOMContentLoaded', () => {
  const button = document.querySelector('.lang-toggle');
  function apply(language) {
    document.documentElement.lang = language === 'zh' ? 'zh-Hant' : 'en';
    document.querySelectorAll('[data-language]').forEach((node) => { node.hidden = node.dataset.language !== language; });
    const privacy = location.pathname.endsWith('privacy.html');
    document.title = language === 'zh' ? `AI額度即時儀表板｜${privacy ? '隱私權政策' : '支援'}` : `AI Quota Dashboard | ${privacy ? 'Privacy policy' : 'Support'}`;
  }
  apply(AQLocale.current());
  button.addEventListener('click', () => apply(AQLocale.set(AQLocale.current() === 'zh' ? 'en' : 'zh')));
});
