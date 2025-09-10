// Authentication Service - AWS Lambda Function
// This service handles user registration, login, and JWT token validation

const AWS = require('aws-sdk');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');

// Initialize AWS services
const dynamodb = new AWS.DynamoDB.DocumentClient();
const sqs = new AWS.SQS();

// Environment variables (set in Lambda configuration)
const USERS_TABLE = process.env.USERS_TABLE || 'users-table';
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key';
const SQS_QUEUE_URL = process.env.SQS_QUEUE_URL;

// CORS headers for frontend communication
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
};

/**
 * Main Lambda handler - routes requests to appropriate functions
 */
exports.handler = async (event) => {
  console.log('Received event:', JSON.stringify(event, null, 2));

  try {
    // Handle CORS preflight requests
    if (event.httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'CORS preflight' })
      };
    }

    // Extract route from the event (API Gateway integration)
    const route = event.resource;
    const method = event.httpMethod;
    const body = event.body ? JSON.parse(event.body) : {};
    const headers = event.headers || {};

    console.log(`Processing ${method} ${route}`);

    // Route requests to appropriate handlers
    switch (`${method} ${route}`) {
      case 'POST /auth/register':
        return await handleRegister(body);
      
      case 'POST /auth/login':
        return await handleLogin(body);
      
      case 'GET /auth/me':
        return await handleGetMe(headers);
      
      case 'POST /auth/refresh':
        return await handleRefreshToken(body);
        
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
 * Handle user registration
 */
async function handleRegister(body) {
  const { name, email, password } = body;

  // Validation
  if (!name || !email || !password) {
    return createResponse(400, { message: 'Name, email, and password are required' });
  }

  if (password.length < 6) {
    return createResponse(400, { message: 'Password must be at least 6 characters' });
  }

  if (!isValidEmail(email)) {
    return createResponse(400, { message: 'Please provide a valid email address' });
  }

  try {
    // Check if user already exists
    const existingUser = await getUserByEmail(email);
    if (existingUser) {
      return createResponse(409, { message: 'User already exists with this email' });
    }

    // Hash password
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // Create user object
    const userId = uuidv4();
    const now = new Date().toISOString();
    
    const user = {
      userId,
      email: email.toLowerCase(),
      name: name.trim(),
      passwordHash,
      isActive: true,
      emailVerified: false, // For future email verification feature
      createdAt: now,
      updatedAt: now,
      loginCount: 0,
      lastLoginAt: null
    };

    // Save user to DynamoDB
    await dynamodb.put({
      TableName: USERS_TABLE,
      Item: user
    }).promise();

    // Generate JWT token
    const token = generateJWT(user);

    // Send welcome message to SQS for other services to process
    await sendToSQS({
      eventType: 'USER_REGISTERED',
      userId: user.userId,
      email: user.email,
      name: user.name,
      timestamp: now
    });

    // Return user data (without password hash)
    const { passwordHash: _, ...userResponse } = user;
    
    return createResponse(201, {
      message: 'User registered successfully',
      token,
      user: userResponse
    });

  } catch (error) {
    console.error('Registration error:', error);
    return createResponse(500, { message: 'Failed to register user' });
  }
}

/**
 * Handle user login
 */
async function handleLogin(body) {
  const { email, password } = body;

  // Validation
  if (!email || !password) {
    return createResponse(400, { message: 'Email and password are required' });
  }

  try {
    // Get user from database
    const user = await getUserByEmail(email);
    if (!user) {
      return createResponse(401, { message: 'Invalid email or password' });
    }

    // Check if user is active
    if (!user.isActive) {
      return createResponse(401, { message: 'Account is deactivated' });
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return createResponse(401, { message: 'Invalid email or password' });
    }

    // Update login statistics
    const now = new Date().toISOString();
    await dynamodb.update({
      TableName: USERS_TABLE,
      Key: { email: user.email },
      UpdateExpression: 'SET loginCount = loginCount + :inc, lastLoginAt = :now, updatedAt = :now',
      ExpressionAttributeValues: {
        ':inc': 1,
        ':now': now
      }
    }).promise();

    // Generate JWT token
    const token = generateJWT(user);

    // Send login event to SQS
    await sendToSQS({
      eventType: 'USER_LOGGED_IN',
      userId: user.userId,
      email: user.email,
      timestamp: now
    });

    // Return user data (without password hash)
    const { passwordHash: _, ...userResponse } = user;
    userResponse.lastLoginAt = now;
    userResponse.loginCount = (user.loginCount || 0) + 1;

    return createResponse(200, {
      message: 'Login successful',
      token,
      user: userResponse
    });

  } catch (error) {
    console.error('Login error:', error);
    return createResponse(500, { message: 'Failed to login' });
  }
}

/**
 * Handle get current user (validate token)
 */
async function handleGetMe(headers) {
  try {
    // Extract token from Authorization header
    const authHeader = headers.Authorization || headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return createResponse(401, { message: 'Authorization token required' });
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    // Verify and decode JWT token
    const decoded = jwt.verify(token, JWT_SECRET);
    
    // Get fresh user data from database
    const user = await getUserByEmail(decoded.email);
    if (!user || !user.isActive) {
      return createResponse(401, { message: 'Invalid or expired token' });
    }

    // Return user data (without password hash)
    const { passwordHash: _, ...userResponse } = user;

    return createResponse(200, {
      message: 'Token valid',
      user: userResponse
    });

  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return createResponse(401, { message: 'Invalid or expired token' });
    }
    
    console.error('Get me error:', error);
    return createResponse(500, { message: 'Failed to validate token' });
  }
}

/**
 * Handle token refresh
 */
async function handleRefreshToken(body) {
  const { refreshToken } = body;

  if (!refreshToken) {
    return createResponse(400, { message: 'Refresh token required' });
  }

  try {
    // Verify refresh token (in a real app, you'd store refresh tokens separately)
    const decoded = jwt.verify(refreshToken, JWT_SECRET);
    
    // Get user from database
    const user = await getUserByEmail(decoded.email);
    if (!user || !user.isActive) {
      return createResponse(401, { message: 'Invalid refresh token' });
    }

    // Generate new access token
    const newToken = generateJWT(user);

    return createResponse(200, {
      message: 'Token refreshed',
      token: newToken
    });

  } catch (error) {
    console.error('Refresh token error:', error);
    return createResponse(401, { message: 'Invalid refresh token' });
  }
}

/**
 * Helper Functions
 */

// Get user by email from DynamoDB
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

// Generate JWT token
function generateJWT(user) {
  const payload = {
    userId: user.userId,
    email: user.email,
    name: user.name,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + (24 * 60 * 60) // 24 hours
  };
  
  return jwt.sign(payload, JWT_SECRET);
}

// Send message to SQS for other microservices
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
    // Don't fail the main operation if SQS fails
  }
}

// Validate email format
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

// Create standardized HTTP response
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