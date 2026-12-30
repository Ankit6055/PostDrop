-- PostDrop only ever uploaded Shorts, so links it already saved open as Shorts too.
UPDATE `publish_jobs` SET `link`=replace(`link`,'https://www.youtube.com/watch?v=','https://www.youtube.com/shorts/') WHERE `provider`='youtube' AND `link` LIKE 'https://www.youtube.com/watch?v=%';
