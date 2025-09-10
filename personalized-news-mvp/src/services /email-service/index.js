// Email Service - AWS Lambda Function
// Subscribes to SNS notifications from News Aggregation Service
// Generates and sends personalized email digests to users

const AWS = require('aws-sdk');

// Initialize AWS services
const ses = new AWS.SES();
const dynamodb = new AWS.DynamoDB.DocumentClient();
const s3 = new AWS.S3();

// Environment variables
const USERS_TABLE = process.env.USERS_TABLE || 'users-table';
const PREFERENCES_TABLE = process.env.PREFERENCES_TABLE || 'user-preferences-table';
const S3_BUCKET = process.env.S3_BUCKET || 'news-mvp-cache';
const SES_SENDER_EMAIL = process.env.SES_SENDER_EMAIL || 'your-email@gmail.com';
const SES_REGION = process.env.SES_REGION || 'eu-west-2';

// Topic configuration with emojis and labels
const TOPIC_CONFIG = {
  crypto: { emoji: '🚀', label: 'CRYPTO & WEB3' },
  ai: { emoji: '🤖', label: 'ARTIFICIAL INTELLIGENCE' },
  stocks: { emoji: '📈', label: 'STOCK MARKET' },
  tech: { emoji: '💻', label: 'TECH NEWS' },
  fintech: { emoji: '💳', label: 'BANKING & FINTECH' },
  startups: { emoji: '🦄', label: 'STARTUP WORLD' },
  climate: { emoji: '🌱', label: 'CLIMATE TECH' }
};

/**
 * Main Lambda handler - processes SNS notifications
 */
exports.handler = async (event) => {
  console.log('📧 Email Service Started');
  console.log('Event:', JSON.stringify(event, null, 2));

  try {
    // Handle SNS trigger
    if (event.Records && event.Records[0].EventSource === 'aws:sns') {
      return await handleSNSMessage(event.Records[0].Sns);
    }
    
    // Handle direct invocation (for testing)
    else {
      console.log('🧪 Direct invocation - processing all active users');
      return await processAllUsers();
    }

  } catch (error) {
    console.error('💥 Error in email service:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Email service error',
        error: error.message
      })
    };
  }
};

/**
 * Handle SNS message from News Aggregation Service
 */
async function handleSNSMessage(snsMessage) {
  console.log('📢 Processing SNS message:', snsMessage.Subject);
  
  let newsUpdate;
  try {
    newsUpdate = JSON.parse(snsMessage.Message);
  } catch (error) {
    console.error('❌ Failed to parse SNS message:', error);
    return { statusCode: 400, body: 'Invalid SNS message format' };
  }

  if (newsUpdate.eventType === 'NEWS_CONTENT_UPDATED') {
    console.log('🆕 News content updated:', newsUpdate.summary.updatedTopics);
    return await processEmailDigests(newsUpdate.summary);
  }

  return { statusCode: 200, body: 'SNS message processed' };
}

/**
 * Process email digests for updated topics
 */
async function processEmailDigests(updateSummary) {
  const { updatedTopics, date } = updateSummary;
  
  console.log(`📊 Processing digests for topics: ${updatedTopics.join(', ')}`);

  // Get all active users with preferences
  const activeUsers = await getAllActiveUsers();
  console.log(`👥 Found ${activeUsers.length} active users`);

  let emailsSent = 0;
  let emailsSkipped = 0;
  let errors = [];

  // Process each user
  for (const user of activeUsers) {
    try {
      // Get user preferences
      const preferences = await getUserPreferences(user.email);
      
      if (!preferences || !preferences.topics || preferences.topics.length === 0) {
        console.log(`⏭️ Skipping ${user.email} - no topic preferences`);
        emailsSkipped++;
        continue;
      }

      // Check if user has any updated topics
      const userUpdatedTopics = preferences.topics.filter(topic => 
        updatedTopics.includes(topic)
      );

      if (userUpdatedTopics.length === 0) {
        console.log(`⏭️ Skipping ${user.email} - no relevant updates`);
        emailsSkipped++;
        continue;
      }

      // Generate and send personalized email
      await generateAndSendEmail(user, preferences, userUpdatedTopics, date);
      emailsSent++;
      
      console.log(`✅ Email sent to ${user.email}`);

      // Rate limiting - small delay between emails
      await new Promise(resolve => setTimeout(resolve, 100));

    } catch (error) {
      console.error(`❌ Error processing ${user.email}:`, error);
      errors.push({ email: user.email, error: error.message });
    }
  }

  console.log(`📊 Email processing complete: ${emailsSent} sent, ${emailsSkipped} skipped, ${errors.length} errors`);

  return {
    statusCode: 200,
    body: JSON.stringify({
      message: 'Email digests processed',
      emailsSent,
      emailsSkipped,
      errors: errors.length,
      details: errors
    })
  };
}

/**
 * Process all users (for testing/manual triggers)
 */
async function processAllUsers() {
  const today = new Date().toISOString().split('T')[0];
  
  // Simulate news update for all topics
  const mockUpdate = {
    updatedTopics: Object.keys(TOPIC_CONFIG),
    date: today
  };

  return await processEmailDigests(mockUpdate);
}

/**
 * Get all active users from DynamoDB
 */
async function getAllActiveUsers() {
  const params = {
    TableName: USERS_TABLE,
    FilterExpression: 'isActive = :active',
    ExpressionAttributeValues: {
      ':active': true
    }
  };

  try {
    const result = await dynamodb.scan(params).promise();
    return result.Items || [];
  } catch (error) {
    console.error('❌ Error getting users:', error);
    return [];
  }
}

/**
 * Get user preferences from DynamoDB
 */
async function getUserPreferences(email) {
  try {
    const result = await dynamodb.get({
      TableName: PREFERENCES_TABLE,
      Key: { email: email.toLowerCase() }
    }).promise();
    
    return result.Item;
  } catch (error) {
    console.error(`❌ Error getting preferences for ${email}:`, error);
    return null;
  }
}

/**
 * Generate and send personalized email
 */
async function generateAndSendEmail(user, preferences, relevantTopics, date) {
  console.log(`📧 Generating email for ${user.email} with topics: ${relevantTopics.join(', ')}`);

  // Get news content for user's topics
  const newsContent = await getNewsForTopics(relevantTopics, date);
  
  if (!newsContent || Object.keys(newsContent).length === 0) {
    console.log(`⚠️ No news content found for ${user.email}`);
    return;
  }

  // Generate email HTML
  const emailHtml = generateEmailHTML(user, newsContent, relevantTopics);
  const subject = generateEmailSubject(relevantTopics);

  // Send via SES
  await sendEmailViaSES(user.email, subject, emailHtml);
}

/**
 * Get news content from S3 for specific topics
 */
async function getNewsForTopics(topics, date) {
  const newsContent = {};

  for (const topic of topics) {
    try {
      const s3Key = `news-cache/${topic}/${date}.json`;
      
      const s3Object = await s3.getObject({
        Bucket: S3_BUCKET,
        Key: s3Key
      }).promise();

      const topicNews = JSON.parse(s3Object.Body.toString());
      
      // Only include topics with articles
      if (topicNews.articles && topicNews.articles.length > 0) {
        // Limit to top 5 articles per topic for email brevity
        newsContent[topic] = {
          ...topicNews,
          articles: topicNews.articles.slice(0, 5)
        };
      }

    } catch (error) {
      console.error(`❌ Error getting news for topic ${topic}:`, error);
      // Continue with other topics
    }
  }

  return newsContent;
}

/**
 * Generate email subject line
 */
function generateEmailSubject(topics) {
  const topicLabels = topics.map(topic => TOPIC_CONFIG[topic]?.emoji || '📰').slice(0, 3);
  return `${topicLabels.join('')} Your Daily Tech Digest - ${new Date().toLocaleDateString()}`;
}

/**
 * Generate HTML email content
 */
function generateEmailHTML(user, newsContent, topics) {
  const firstName = user.name.split(' ')[0];
  const topicSections = Object.entries(newsContent)
    .map(([topicId, topicData]) => generateTopicSection(topicId, topicData))
    .join('\n');

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Your Daily Tech Digest</title>
    <style>
        body { 
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; 
            line-height: 1.6; 
            color: #333; 
            max-width: 600px; 
            margin: 0 auto; 
            padding: 20px;
            background-color: #f8fafc;
        }
        .container { 
            background: white; 
            border-radius: 12px; 
            padding: 30px; 
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
        }
        .header { 
            text-align: center; 
            margin-bottom: 30px; 
            padding-bottom: 20px; 
            border-bottom: 2px solid #667eea;
        }
        .header h1 { 
            color: #667eea; 
            margin: 0; 
            font-size: 28px;
        }
        .greeting { 
            color: #4a5568; 
            font-size: 18px; 
            margin-bottom: 25px;
        }
        .topic-section { 
            margin-bottom: 35px; 
            padding: 20px; 
            border-left: 4px solid #667eea; 
            background-color: #f7fafc;
            border-radius: 0 8px 8px 0;
        }
        .topic-header { 
            color: #2d3748; 
            font-size: 20px; 
            font-weight: bold; 
            margin-bottom: 15px;
            display: flex;
            align-items: center;
        }
        .article { 
            margin-bottom: 20px; 
            padding: 15px; 
            background: white; 
            border-radius: 8px;
            border: 1px solid #e2e8f0;
        }
        .article h3 { 
            margin: 0 0 8px 0; 
            font-size: 16px;
        }
        .article h3 a { 
            color: #2d3748; 
            text-decoration: none;
            font-weight: 600;
        }
        .article h3 a:hover { 
            color: #667eea; 
            text-decoration: underline;
        }
        .article p { 
            margin: 0; 
            color: #718096; 
            font-size: 14px;
        }
        .article .source { 
            color: #a0aec0; 
            font-size: 12px; 
            margin-top: 5px;
        }
        .footer { 
            margin-top: 40px; 
            padding-top: 20px; 
            border-top: 1px solid #e2e8f0; 
            text-align: center; 
            color: #718096; 
            font-size: 14px;
        }
        .footer a { 
            color: #667eea; 
            text-decoration: none;
        }
        .footer a:hover { 
            text-decoration: underline;
        }
        @media (max-width: 600px) {
            body { padding: 10px; }
            .container { padding: 20px; }
            .header h1 { font-size: 24px; }
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>📰 Your Daily Tech Digest</h1>
        </div>
        
        <div class="greeting">
            Hi ${firstName}! 👋<br>
            Here's your personalized news digest for today:
        </div>
        
        ${topicSections}
        
        <div class="footer">
            <p>
                🎯 <a href="#">Manage your preferences</a> | 
                📧 <a href="#">Unsubscribe</a>
            </p>
            <p style="margin-top: 15px; font-size: 12px;">
                You're receiving this because you subscribed to personalized news digests.<br>
                This email was generated automatically based on your selected topics.
            </p>
        </div>
    </div>
</body>
</html>`;
}

/**
 * Generate HTML section for a specific topic
 */
function generateTopicSection(topicId, topicData) {
  const config = TOPIC_CONFIG[topicId];
  if (!config) return '';

  const articlesHtml = topicData.articles.map(article => `
    <div class="article">
        <h3><a href="${article.url}" target="_blank">${article.title}</a></h3>
        <p>${article.description || article.summary || ''}</p>
        <div class="source">${article.source} • ${new Date(article.publishedAt).toLocaleDateString()}</div>
    </div>
  `).join('');

  return `
    <div class="topic-section">
        <div class="topic-header">
            ${config.emoji} ${config.label} (${topicData.articles.length} articles)
        </div>
        ${articlesHtml}
    </div>
  `;
}

/**
 * Send email via AWS SES
 */
async function sendEmailViaSES(toEmail, subject, htmlBody) {
  const params = {
    Source: SES_SENDER_EMAIL,
    Destination: {
      ToAddresses: [toEmail]
    },
    Message: {
      Subject: {
        Data: subject,
        Charset: 'UTF-8'
      },
      Body: {
        Html: {
          Data: htmlBody,
          Charset: 'UTF-8'
        }
      }
    }
  };

  try {
    const result = await ses.sendEmail(params).promise();
    console.log(`✅ Email sent successfully to ${toEmail}, MessageId: ${result.MessageId}`);
    return result;
  } catch (error) {
    console.error(`❌ Failed to send email to ${toEmail}:`, error);
    throw error;
  }
}