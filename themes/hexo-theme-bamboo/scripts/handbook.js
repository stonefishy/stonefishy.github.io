'use strict';

const sections = [
  ['cheat-sheets', 'Cheat Sheets', 'Quick-review tables of services, concepts and commands.', 'M4 6l6 6-6 6m8 0h8'],
  ['best-practices', 'Best Practices', 'Patterns and checklists for reliable software.', 'M21 12a9 9 0 1 1-5-8M8 11l4 4 9-11'],
  ['concepts', 'Concepts', 'Technical ideas explained with diagrams and examples.', 'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zm1 4h4'],
  ['comparisons', 'Comparisons', 'Compare tools and their trade-offs side by side.', 'M3 7h18l-4-4m4 14H3l4 4'],
  ['case-studies', 'Case Studies', 'End-to-end system design walkthroughs, from requirements to trade-offs.', 'M3 4h7v6H3zM14 4h7v6h-7zM8.5 14h7v6h-7zM6.5 10v2h11v-2M12 12v2'],
  ['recipes', 'Troubleshooting', 'Symptom-to-fix playbooks for production problems.', 'M4 4h16v16H4zM8 9h8m-8 5h5'],
  ['resources', 'Resources', 'Selected tools, books and learning materials.', 'M13 3h8v8m0-8L10 14m0-9H4v15h15v-6'],
  ['glossary', 'Glossary', 'Technical terms and acronyms in plain English.', 'M2 19l6-15 6 15M4 14h8m10 5v-8m0 4a4 4 0 1 1-8 0 4 4 0 1 1 8 0']
].map(([slug, title, description, icon]) => ({ slug, title, description, icon, path: `handbook/${slug}/` }));

hexo.extend.helper.register('handbook_sections', () => sections);
const entryPath = item => item.path.replace(/\/index\.html$/, '/');
hexo.extend.helper.register('handbook_path', entryPath);
hexo.extend.generator.register('handbook', ({ pages }) => {
  const routes = sections.map(section => ({
    path: section.path,
    layout: 'handbook',
    data: { layout: 'handbook', section: section.slug, title: section.title }
  }));
  pages.filter(item => item.legacy && item.path.startsWith('handbook/cheat-sheets/')).each(item => {
    const target = hexo.config.root + entryPath(item);
    routes.push({
      path: item.path.replace('handbook/cheat-sheets/', 'handbook/'),
      data: `<!doctype html><html lang="en"><meta charset="utf-8"><title>Moved</title>
        <link rel="canonical" href="${target}"><meta http-equiv="refresh" content="0;url=${target}">
        <a href="${target}">Continue to the cheat sheet</a></html>`
    });
  });
  return routes;
});
