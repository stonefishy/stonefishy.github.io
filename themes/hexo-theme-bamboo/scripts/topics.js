'use strict';

const topicName = name => hexo.theme.config.topics[name]?.name || name;
const postTopic = post => hexo.theme.config.topics[post.categories.first()?.name];
const inTopic = post => Boolean(postTopic(post));
const topicTags = tags => tags.toArray().filter(tag => tag.posts.toArray().some(inTopic));
hexo.extend.helper.register('topic_name', topicName);
hexo.extend.helper.register('in_topic', inTopic);
hexo.extend.helper.register('topic_tags', topicTags);
hexo.extend.helper.register('post_topic', postTopic);
hexo.extend.helper.register('start_posts', function (category) {
  return (hexo.theme.config.topics[category]?.start || []).map(slug => {
    const post = this.site.posts.findOne({ slug });
    if (!post) throw new Error(`Start here post not found: ${slug}`);
    return post;
  });
});
hexo.extend.helper.register('series_posts', function (post) {
  if (!post.series) return [];
  return this.site.posts.filter(item => item.series === post.series).sort('seriesOrder').toArray();
});
hexo.extend.helper.register('featured_posts', function () {
  return this.site.posts.filter(post => post.featured === true && inTopic(post)).sort('-date');
});
// Homepage: newest featured post per topic artwork, so the three cards never share an icon.
hexo.extend.helper.register('home_featured_posts', function () {
  const arts = new Set();
  return this.site.posts.filter(post => post.featured === true && inTopic(post)).sort('-date').toArray().filter(post => {
    const {art} = postTopic(post);
    if (arts.has(art) || arts.size === 3) return false;
    arts.add(art);
    return true;
  });
});

hexo.extend.generator.register('topics', ({ categories, tags }) => {
  const subjects = categories.toArray()
    .filter(item => hexo.theme.config.topics[item.name])
    .map(item => ({ name: topicName(item.name), path: item.path, length: item.length }));
  const topics = [...subjects, ...topicTags(tags)]
    .filter(item => item.length)
    .sort((a, b) => b.length - a.length)
    .map(item => ({ title: item.name, url: hexo.config.root + item.path, count: item.length }));
  return { path: 'topics.json', data: JSON.stringify(topics) };
});
