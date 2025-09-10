// User Management Service - AWS Lambda Function
// This service handles user preferences, subscriptions, and profile management

const AWS = require('aws-sdk');
const jwt = require('jsonwebtoken');

// Initialize AWS services
const dynamodb = new AWS.DynamoDB.DocumentClient();
const sqs = new AWS.SQS();

// Environment variables
const USERS_TABLE = process.env.USERS_TABLE || 'users-table';
const PREFERENCES_TABLE = process.env.PREFERENCES_TABLE || 'user-preferences-table';
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key';
const SQS_QUEUE_URL = process.env.SQS_QUEUE_URL;

// Available topics configuration
const AVAILABLE_TOPICS = [
  'crypto', 'ai', 'stocks', 'tech', 'fintech', 'startups', 'climate'
];

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
};

/**
 * Main Lambda handler
 */
exports.handler = async (event) => {
  console.log('User Management Service - Received event:', JSON.stringify(event, null, 2));

  try {
    // Handle CORS preflight
    if (event.httpMethod === 'OPTIONS') {
      return createResponse(200, { message: 'CORS preflight' });
    }

    // Extract request details
    const route = event.resource;
    const method = event.httpMethod;
    const body = event.body ? JSON.parse(event.body) : {};
    const headers = event.headers || {};
    const pathParameters = event.pathParameters || {};

    console.log(`Processing ${method} ${route}`);

    // Authenticate user for all routes (except health check)
    let currentUser = null;
    if (route !== '/users/health') {
      const authResult = await authenticateUser(headers);
      if (authResult.error) {
        return authResult.response;
      }
      currentUser = authResult.user;
    }

    // Route requests
    switch (`${method} ${route}`) {
      case 'GET /users/health':
        return await handleHealthCheck();
      
      case 'GET /users/preferences':
        return await handleGetPreferences(currentUser);
      
      case 'PUT /users/preferences':
        return await handleUpdatePreferences(currentUser, body);
      
      case 'GET /users/profile':
        return await handleGetProfile(currentUser);
      
      case 'PUT /users/profile':
        return await handleUpdateProfile(currentUser, body);
      
      case 'DELETE /users/account':
        return await handleDeleteAccount(currentUser);
      
      case 'GET /users/topics':
        return await handleGetAvailableTopics();
        
      default:
        return createResponse(404, { message: 'Route not found' });
    }

  } catch (error) {
    console.error('Error processing request:', error);
    return createResponse(500, { 
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * Health check endpoint
 */
async function handleHealthCheck() {
  return createResponse(200, {
    service: 'User Management Service',
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
}

/**
 * Get user preferences
 */
async function handleGetPreferences(user) {
  try {
    // Get preferences from database
    const preferences = await getUserPreferences(user.email);
    
    return createResponse(200, {
      message: 'Preferences retrieved successfully',
      preferences: {
        topics: preferences?.topics || [],
        emailFrequency: preferences?.emailFrequency || 'daily',
        timeZone: preferences?.timeZone || 'UTC',
        digestTime: preferences?.digestTime || '08:00'
      }
    });

  } catch (error) {
    console.error('Error getting preferences:', error);
    return createResponse(500, { message: 'Failed to get preferences' });
  }
}

/**
 * Update user preferences
 */
async function handleUpdatePreferences(user, body) {
  const { topics, emailFrequency, timeZone, digestTime } = body;

  try {
    // Validate topics
    if (topics && !Array.isArray(topics)) {
      return createResponse(400, { message: 'Topics must be an array' });
    }

    if (topics) {
      const invalidTopics = topics.filter(topic => !AVAILABLE_TOPICS.includes(topic));
      if (invalidTopics.length > 0) {
        return createResponse(400, { 
          message: `Invalid topics: ${invalidTopics.join(', ')}`,
          availableTopics: AVAILABLE_TOPICS
        });
      }
    }

    // Validate email frequency
    if (emailFrequency && !['daily', 'weekly', 'disabled'].includes(emailFrequency)) {
      return createResponse(400, { 
        message: 'Email frequency must be: daily, weekly, or disabled' 
      });
    }

    // Get current preferences
    const currentPreferences = await getUserPreferences(user.email) || {};

    // Build updated preferences
    const updatedPreferences = {
      email: user.email,
      userId: user.userId,
      topics: topics !== undefined ? topics : (currentPreferences.topics || []),
      emailFrequency: emailFrequency || currentPreferences.emailFrequency || 'daily',
      timeZone: timeZone || currentPreferences.timeZone || 'UTC',
      digestTime: digestTime || currentPreferences.digestTime || '08:00',
      updatedAt: new Date().toISOString(),
      createdAt: currentPreferences.createdAt || new Date().toISOString()
    };

    // Save to database
    await dynamodb.put({
      TableName: PREFERENCES_TABLE,
      Item: updatedPreferences
    }).promise();

    // Send update event to SQS for other services
    await sendToSQS({
      eventType: 'USER_PREFERENCES_UPDATED',
      userId: user.userId,
      email: user.email,
      preferences: updatedPreferences,
      timestamp: updatedPreferences.updatedAt
    });

    return createResponse(200, {
      message: 'Preferences updated successfully',
      preferences: updatedPreferences
    });

  } catch (error) {
    console.error('Error updating preferences:', error);
    return createResponse(500, { message: 'Failed to update preferences' });
  }
}

/**
 * Get user profile
 */
async function handleGetProfile(user) {
  try {
    // Get fresh user data from users table
    const userData = await getUserByEmail(user.email);
    if (!userData) {
      return createResponse(404, { message: 'User not found' });
    }

    // Get user preferences
    const preferences = await getUserPreferences(user.email);

    // Remove sensitive data
    const { passwordHash: _, ...profile } = userData;

    return createResponse(200, {
      message: 'Profile retrieved successfully',
      profile: {
        ...profile,
        preferences: preferences || {}
      }
    });

  } catch (error) {
    console.error('Error getting profile:', error);
    return createResponse(500, { message: 'Failed to get profile' });
  }
}

/**
 * Update user profile
 */
async function handleUpdateProfile(user, body) {
  const { name, timeZone } = body;

  // Validation
  if (!name || name.trim().length === 0) {
    return createResponse(400, { message: 'Name is required' });
  }

  try {
    const now = new Date().toISOString();

    // Update user in users table
    await dynamodb.update({
      TableName: USERS_TABLE,
      Key: { email: user.email },
      UpdateExpression: 'SET #name = :name, updatedAt = :now',
      ExpressionAttributeNames: {
        '#name': 'name'
      },
      ExpressionAttributeValues: {
        ':name': name.trim(),
        ':now': now
      }
    }).promise();

    // Update timezone in preferences if provided
    if (timeZone) {
      await dynamodb.update({
        TableName: PREFERENCES_TABLE,
        Key: { email: user.email },
        UpdateExpression: 'SET timeZone = :timeZone, updatedAt = :now',
        ExpressionAttributeValues: {
          ':timeZone': timeZone,
          ':now': now
        }
      }).promise();
    }

    // Send update event to SQS
    await sendToSQS({
      eventType: 'USER_PROFILE_UPDATED',
      userId: user.userId,
      email: user.email,
      updates: { name: name.trim(), timeZone },
      timestamp: now
    });

    return createResponse(200, {
      message: 'Profile updated successfully',
      updates: {
        name: name.trim(),
        timeZone: timeZone || user.timeZone,
        updatedAt: now
      }
    });

  } catch (error) {
    console.error('Error updating profile:', error);
    return createResponse(500, { message: 'Failed to update profile' });
  }
}

/**
 * Delete user account
 */
async function handleDeleteAccount(user) {
  try {
    const now = new Date().toISOString();

    // Soft delete - mark as inactive instead of hard delete
    await dynamodb.update({
      TableName: USERS_TABLE,
      Key: { email: user.email },
      UpdateExpression: 'SET isActive = :inactive, deletedAt = :now, updatedAt = :now',
      ExpressionAttributeValues: {
        ':inactive': false,
        ':now': now
      }
    }).promise();

    // Also delete preferences
    await dynamodb.delete({
      TableName: PREFERENCES_TABLE,
      Key: { email: user.email }
    }).promise();

    // Send deletion event to SQS
    await sendToSQS({
      eventType: 'USER_ACCOUNT_DELETED',
      userId: user.userId,
      email: user.email,
      timestamp: now
    });

    return createResponse(200, {
      message: 'Account deactivated successfully'
    });

  } catch (error) {
    console.error('Error deleting account:', error);
    return createResponse(500, { message: 'Failed to delete account' });
  }
}

/**
 * Get available topics
 */
async function handleGetAvailableTopics() {
  const topicsWithMetadata = [
    { id: 'crypto', label: 'Crypto & Web3', emoji: '🚀', description: 'Bitcoin, NFTs, DeFi madness' },
    { id: 'ai', label: 'Artificial Intelligence', emoji: '🤖', description: 'ChatGPT, ML, the future is here' },
    { id: 'stocks', label: 'Stock Market', emoji: '📈', description: 'Stonks, GameStop, investing tips' },
    { id: 'tech', label: 'Tech News', emoji: '💻', description: 'Apple, Google, startup drama' },
    { id: 'fintech', label: 'Banking & FinTech', emoji: '💳', description: 'Digital payments, neobanks' },
    { id: 'startups', label: 'Startup World', emoji: '🦄', description: 'Unicorns, funding rounds, founders' },
    { id: 'climate', label: 'Climate Tech', emoji: '🌱', description: 'Green energy, sustainability' }
  ];

  return createResponse(200, {
    message: 'Available topics retrieved successfully',
    topics: topicsWithMetadata
  });
}

/**
 * Helper Functions
 */

// Authenticate user from JWT token
async function authenticateUser(headers) {
  try {
    const authHeader = headers.Authorization || headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return {
        error: true,
        response: createResponse(401, { message: 'Authorization token required' })
      };
    }

    const token = authHeader.substring(7);
    const decoded = jwt.verify(token, JWT_SECRET);
    
    // Get user from database to ensure they're still active
    const user = await getUserByEmail(decoded.email);
    if (!user || !user.isActive) {
      return {
        error: true,
        response: createResponse(401, { message: 'Invalid or expired token' })
      };
    }

    return { error: false, user };

  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return {
        error: true,
        response: createResponse(401, { message: 'Invalid or expired token' })
      };
    }
    throw error;
  }
}

// Get user by email
async function getUserByEmail(email) {
  try {
    const result = await dynamodb.get({
      TableName: USERS_TABLE,
      Key: { email: email.toLowerCase() }
    }).promise();
    
    return result.Item;
  } catch (error) {
    console.error('Error getting user by email:', error);
    return null;
  }
}

// Get user preferences
async function getUserPreferences(email) {
  try {
    const result = await dynamodb.get({
      TableName: PREFERENCES_TABLE,
      Key: { email: email.toLowerCase() }
    }).promise();
    
    return result.Item;
  } catch (error) {
    console.error('Error getting user preferences:', error);
    return null;
  }
}

// Send message to SQS
async function sendToSQS(message) {
  if (!SQS_QUEUE_URL) {
    console.log('SQS_QUEUE_URL not configured, skipping message:', message);
    return;
  }

  try {
    await sqs.sendMessage({
      QueueUrl: SQS_QUEUE_URL,
      MessageBody: JSON.stringify(message),
      MessageAttributes: {
        eventType: {
          DataType: 'String',
          StringValue: message.eventType
        }
      }
    }).promise();
    
    console.log('Message sent to SQS:', message.eventType);
  } catch (error) {
    console.error('Failed to send SQS message:', error);
  }
}

// Create HTTP response
function createResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  };
}