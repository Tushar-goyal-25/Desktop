// News Aggregation Service - AWS Lambda Function
// Fetches news from external APIs and stores in S3, organized by topic

const AWS = require('aws-sdk');

// Initialize AWS services
const s3 = new AWS.S3();
const sns = new AWS.SNS();

// Environment variables
const S3_BUCKET = process.env.S3_BUCKET || 'news-mvp-cache';
const SNS_TOPIC_ARN = process.env.SNS_TOPIC_ARN;
const NEWSAPI_KEY = process.env.NEWSAPI_KEY || '273cc08920024121b548e1d4f94e270b';
const FINNHUB_KEY = process.env.FINNHUB_KEY || 'd30sk6pr01qnu2qvg8c0d30sk6pr01qnu2qvg8cg';

// Topic configuration with search queries
const TOPICS_CONFIG = {
  crypto: {
    newsApiQuery: 'cryptocurrency OR bitcoin OR ethereum OR blockchain OR crypto',
    finnhubCategory: 'general',
    keywords: ['bitcoin', 'ethereum', 'cryptocurrency', 'blockchain', 'crypto', 'defi']
  },
  ai: {
    newsApiQuery: 'artificial intelligence OR machine learning OR AI OR neural network',
    finnhubCategory: 'technology',
    keywords: ['ai', 'artificial intelligence', 'machine learning', 'neural', 'openai', 'chatgpt']
  },
  stocks: {
    newsApiQuery: 'stock market OR NYSE OR NASDAQ OR trading OR investment',
    finnhubCategory: 'general',
    keywords: ['stock', 'market', 'trading', 'investment', 'shares', 'equity']
  },
  tech: {
    newsApiQuery: 'technology OR startup OR silicon valley OR tech company',
    finnhubCategory: 'technology',
    keywords: ['technology', 'startup', 'tech', 'software', 'app', 'digital']
  },
  fintech: {
    newsApiQuery: 'fintech OR digital banking OR payment OR financial technology',
    finnhubCategory: 'general',
    keywords: ['fintech', 'banking', 'payment', 'financial', 'digital payment']
  },
  startups: {
    newsApiQuery: 'startup OR venture capital OR funding OR entrepreneur',
    finnhubCategory: 'general',
    keywords: ['startup', 'venture', 'funding', 'entrepreneur', 'unicorn', 'vc']
  },
  climate: {
    newsApiQuery: 'climate change OR green energy OR sustainability OR renewable',
    finnhubCategory: 'general',
    keywords: ['climate', 'green', 'renewable', 'sustainability', 'environment', 'solar']
  }
};

/**
 * Main Lambda handler
 */
exports.handler = async (event) => {
  console.log('🚀 News Aggregation Service Started');
  console.log('Event:', JSON.stringify(event, null, 2));

  const startTime = new Date();
  const today = startTime.toISOString().split('T')[0]; // YYYY-MM-DD format
  
  console.log(`📅 Processing news for date: ${today}`);

  try {
    const results = {
      date: today,
      processedTopics: [],
      totalArticles: 0,
      updatedTopics: [],
      errors: []
    };

    // Process each topic
    for (const [topicId, config] of Object.entries(TOPICS_CONFIG)) {
      console.log(`\n🔄 Processing topic: ${topicId}`);
      
      try {
        const topicResult = await processTopicNews(topicId, config, today);
        results.processedTopics.push(topicResult);
        results.totalArticles += topicResult.articleCount;
        
        if (topicResult.hasNewContent) {
          results.updatedTopics.push(topicId);
        }
        
      } catch (error) {
        console.error(`❌ Error processing topic ${topicId}:`, error);
        results.errors.push({
          topic: topicId,
          error: error.message
        });
      }
    }

    // Update metadata
    await updateMetadata(results);

    // Send SNS notification if we have new content
    if (results.updatedTopics.length > 0) {
      await sendContentUpdateNotification(results);
    }

    const duration = new Date() - startTime;
    console.log(`\n✅ News aggregation completed in ${duration}ms`);
    console.log(`📊 Summary: ${results.totalArticles} articles across ${results.processedTopics.length} topics`);
    console.log(`🆕 Updated topics: ${results.updatedTopics.join(', ')}`);

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'News aggregation completed successfully',
        summary: results,
        duration: `${duration}ms`
      })
    };

  } catch (error) {
    console.error('💥 Fatal error in news aggregation:', error);
    
    // Send error notification
    if (SNS_TOPIC_ARN) {
      await sns.publish({
        TopicArn: SNS_TOPIC_ARN,
        Subject: 'News Aggregation Error',
        Message: JSON.stringify({
          error: error.message,
          timestamp: new Date().toISOString()
        })
      }).promise();
    }

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'News aggregation failed',
        error: error.message
      })
    };
  }
};

/**
 * Process news for a specific topic
 */
async function processTopicNews(topicId, config, date) {
  console.log(`📰 Fetching news for topic: ${topicId}`);
  
  const articles = [];
  
  // Fetch from NewsAPI
  try {
    const newsApiArticles = await fetchNewsAPIArticles(config.newsApiQuery);
    console.log(`📰 NewsAPI returned ${newsApiArticles.length} articles for ${topicId}`);
    articles.push(...newsApiArticles);
  } catch (error) {
    console.error(`❌ NewsAPI error for ${topicId}:`, error.message);
  }

  // Fetch from Finnhub
  try {
    const finnhubArticles = await fetchFinnhubArticles(config.finnhubCategory);
    console.log(`💰 Finnhub returned ${finnhubArticles.length} articles for ${topicId}`);
    articles.push(...finnhubArticles);
  } catch (error) {
    console.error(`❌ Finnhub error for ${topicId}:`, error.message);
  }

  // Filter and score articles
  const filteredArticles = filterAndScoreArticles(articles, config.keywords);
  console.log(`🎯 Filtered to ${filteredArticles.length} relevant articles for ${topicId}`);

  // Check if we have new content
  const hasNewContent = filteredArticles.length > 0;

  // Store articles in S3
  if (hasNewContent) {
    await storeArticlesInS3(topicId, date, filteredArticles, config.keywords);
    console.log(`💾 Stored ${filteredArticles.length} articles for ${topicId} in S3`);
  }

  return {
    topic: topicId,
    articleCount: filteredArticles.length,
    hasNewContent,
    topKeywords: extractTopKeywords(filteredArticles, config.keywords)
  };
}

/**
 * Fetch articles from NewsAPI
 */
async function fetchNewsAPIArticles(query) {
  const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(query)}&language=en&sortBy=publishedAt&pageSize=20&apiKey=${NEWSAPI_KEY}`;
  
  console.log('🔗 Calling NewsAPI:', url.replace(NEWSAPI_KEY, 'HIDDEN'));
  
  const response = await fetch(url);
  const data = await response.json();
  
  if (data.status !== 'ok') {
    throw new Error(`NewsAPI error: ${data.message || 'Unknown error'}`);
  }

  return (data.articles || []).map(article => ({
    title: article.title,
    description: article.description,
    content: article.content,
    url: article.url,
    source: article.source.name,
    publishedAt: article.publishedAt,
    apiSource: 'newsapi'
  }));
}

/**
 * Fetch articles from Finnhub
 */
async function fetchFinnhubArticles(category) {
  const url = `https://finnhub.io/api/v1/news?category=${category}&token=${FINNHUB_KEY}`;
  
  console.log('🔗 Calling Finnhub:', url.replace(FINNHUB_KEY, 'HIDDEN'));
  
  const response = await fetch(url);
  const data = await response.json();
  
  if (data.error) {
    throw new Error(`Finnhub error: ${data.error}`);
  }

  return (data || []).slice(0, 20).map(article => ({
    title: article.headline,
    description: article.summary,
    content: article.summary,
    url: article.url,
    source: 'Finnhub',
    publishedAt: new Date(article.datetime * 1000).toISOString(),
    apiSource: 'finnhub'
  }));
}

/**
 * Filter articles by keywords and score relevance
 */
function filterAndScoreArticles(articles, keywords) {
  return articles
    .filter(article => article.title && article.url) // Basic validation
    .map(article => {
      const relevanceScore = calculateRelevanceScore(article, keywords);
      return {
        ...article,
        relevanceScore,
        keywords: findMatchingKeywords(article, keywords)
      };
    })
    .filter(article => article.relevanceScore > 0.3) // Only keep relevant articles
    .sort((a, b) => b.relevanceScore - a.relevanceScore) // Sort by relevance
    .slice(0, 15); // Keep top 15 articles per topic
}

/**
 * Calculate relevance score based on keyword matching
 */
function calculateRelevanceScore(article, keywords) {
  const text = `${article.title} ${article.description}`.toLowerCase();
  let score = 0;
  let matchCount = 0;

  keywords.forEach(keyword => {
    const keywordLower = keyword.toLowerCase();
    if (text.includes(keywordLower)) {
      matchCount++;
      // Title matches are worth more
      if (article.title.toLowerCase().includes(keywordLower)) {
        score += 0.4;
      } else {
        score += 0.2;
      }
    }
  });

  // Boost score if multiple keywords match
  if (matchCount > 1) {
    score += 0.2;
  }

  return Math.min(score, 1.0); // Cap at 1.0
}

/**
 * Find keywords that match in the article
 */
function findMatchingKeywords(article, keywords) {
  const text = `${article.title} ${article.description}`.toLowerCase();
  return keywords.filter(keyword => 
    text.includes(keyword.toLowerCase())
  );
}

/**
 * Extract top keywords from filtered articles
 */
function extractTopKeywords(articles, configKeywords) {
  const keywordCounts = {};
  
  articles.forEach(article => {
    if (article.keywords) {
      article.keywords.forEach(keyword => {
        keywordCounts[keyword] = (keywordCounts[keyword] || 0) + 1;
      });
    }
  });

  return Object.entries(keywordCounts)
    .sort(([,a], [,b]) => b - a)
    .slice(0, 5)
    .map(([keyword]) => keyword);
}

/**
 * Store articles in S3
 */
async function storeArticlesInS3(topicId, date, articles, keywords) {
  const s3Key = `news-cache/${topicId}/${date}.json`;
  
  const data = {
    topic: topicId,
    date: date,
    lastUpdated: new Date().toISOString(),
    totalArticles: articles.length,
    articles: articles,
    topKeywords: extractTopKeywords(articles, keywords),
    metadata: {
      fetchedAt: new Date().toISOString(),
      sources: [...new Set(articles.map(a => a.source))],
      avgRelevanceScore: articles.reduce((sum, a) => sum + a.relevanceScore, 0) / articles.length
    }
  };

  await s3.putObject({
    Bucket: S3_BUCKET,
    Key: s3Key,
    Body: JSON.stringify(data, null, 2),
    ContentType: 'application/json',
    CacheControl: 'max-age=14400' // 4 hours cache
  }).promise();

  console.log(`💾 Stored articles at s3://${S3_BUCKET}/${s3Key}`);
}

/**
 * Update metadata file
 */
async function updateMetadata(results) {
  const metadata = {
    lastUpdate: new Date().toISOString(),
    date: results.date,
    summary: {
      totalTopics: results.processedTopics.length,
      totalArticles: results.totalArticles,
      updatedTopics: results.updatedTopics,
      errors: results.errors
    },
    topicSummary: results.processedTopics.reduce((acc, topic) => {
      acc[topic.topic] = {
        articleCount: topic.articleCount,
        hasContent: topic.hasNewContent,
        topKeywords: topic.topKeywords
      };
      return acc;
    }, {})
  };

  await s3.putObject({
    Bucket: S3_BUCKET,
    Key: 'metadata/last-update.json',
    Body: JSON.stringify(metadata, null, 2),
    ContentType: 'application/json'
  }).promise();

  console.log('📊 Updated metadata file');
}

/**
 * Send SNS notification about content updates
 */
async function sendContentUpdateNotification(results) {
  if (!SNS_TOPIC_ARN) {
    console.log('⚠️ SNS_TOPIC_ARN not configured, skipping notification');
    return;
  }

  const message = {
    eventType: 'NEWS_CONTENT_UPDATED',
    timestamp: new Date().toISOString(),
    summary: {
      date: results.date,
      updatedTopics: results.updatedTopics,
      totalArticles: results.totalArticles,
      topicDetails: results.processedTopics.filter(t => t.hasNewContent)
    }
  };

  try {
    await sns.publish({
      TopicArn: SNS_TOPIC_ARN,
      Subject: `New content available: ${results.updatedTopics.join(', ')}`,
      Message: JSON.stringify(message, null, 2)
    }).promise();

    console.log('📢 Sent SNS notification for content update');
  } catch (error) {
    console.error('❌ Failed to send SNS notification:', error);
  }
}