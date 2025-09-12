# 📰 News MVP - Personalized Daily Digest Platform

http://news-mvp-frontend-tushar.s3-website.eu-west-2.amazonaws.com

A serverless microservices platform that delivers personalized daily news digests to students based on their interests in crypto, AI, tech, fintech, startups, and more.

## 🎯 **Overview**

This MVP demonstrates a complete serverless news aggregation and delivery system built on AWS, featuring:

- **Student-friendly React frontend** with topic selection
- **JWT-based authentication** with automatic email verification
- **Automated news aggregation** from multiple sources (NewsAPI, Finnhub)
- **Personalized email digests** with beautiful HTML templates
- **Scalable microservices architecture** on AWS serverless stack

## 🏗️ **Architecture**

```
Frontend (React/S3)
        ↓
    API Gateway
        ↓
┌─────────────────┬─────────────────┬─────────────────┐
│  Auth Service   │  User Service   │  News Service   │
│  (Lambda)       │  (Lambda)       │  (Lambda)       │
└─────────────────┴─────────────────┴─────────────────┘
        ↓                ↓               ↓
   DynamoDB         DynamoDB        S3 Cache
   (users)       (preferences)         ↓
                                  SNS Topic
                                      ↓
                               Email Service
                                   (Lambda)
                                      ↓
                                  AWS SES
```

## ✨ **Features**

### **User Experience**
- 🎨 **Student-friendly UI** with emoji-based topic selection
- 🔐 **Secure registration/login** with JWT authentication
- 📧 **Automatic email verification** for immediate digest delivery
- 🎯 **Personalized content** based on selected topics
- 📱 **Mobile-responsive** design

### **Content & Delivery**
- 🤖 **Automated news fetching** every 6 hours via EventBridge
- 🔍 **Smart content filtering** with relevance scoring
- 📊 **Multi-source aggregation** (NewsAPI, Finnhub, potential Reddit)
- 📧 **Beautiful HTML email digests** with professional styling
- ⚡ **Real-time notifications** via SNS integration

### **Technical Features**
- 🏗️ **True microservices architecture** with independent deployment
- ☁️ **100% serverless** on AWS (Lambda, DynamoDB, S3, SES, SNS)
- 🔄 **Event-driven communication** between services
- 📈 **Scalable design** handles growth from 10 to 10,000 users
- 💰 **Cost-effective** - runs entirely on AWS free tier for MVP

## 🛠️ **Tech Stack**

### **Frontend**
- **React 18** - Modern React with hooks
- **Axios** - HTTP client for API communication
- **CSS3** - Custom responsive styling with gradients and animations
- **AWS S3** - Static website hosting
- **AWS CloudFront** - Global content delivery

### **Backend Services**
- **AWS Lambda** (Node.js 18) - Serverless compute
- **AWS API Gateway** - REST API with Lambda proxy integration
- **AWS DynamoDB** - NoSQL database for users and preferences
- **AWS S3** - News content caching and static assets
- **AWS SES** - Transactional email delivery
- **AWS SNS** - Inter-service messaging
- **AWS EventBridge** - Scheduled news aggregation

### **External Integrations**
- **NewsAPI** - General tech and business news
- **Finnhub** - Financial and cryptocurrency data

## 📂 **Project Structure**

```
news-mvp/
├── README.md
├── frontend/                    # React application
│   ├── src/
│   │   ├── App.js              # Main React component
│   │   ├── App.css             # Styling
│   │   └── index.js            # React entry point
│   ├── build/                  # Production build
│   └── package.json
│
├── services/                   # Microservices
│   ├── auth-service/
│   │   ├── index.js           # Authentication & registration
│   │   ├── package.json
│   │   └── README.md
│   │
│   ├── user-management-service/
│   │   ├── index.js           # User preferences & profile
│   │   ├── package.json
│   │   └── README.md
│   │
│   ├── news-aggregation-service/
│   │   ├── index.js           # News fetching & caching
│   │   ├── package.json
│   │   └── README.md
│   │
│   └── email-service/
│       ├── index.js           # Email digest generation
│       ├── package.json
│       └── README.md
│
└── docs/
    ├── architecture.md
    ├── deployment.md
    └── api-documentation.md
```

## 🚀 **Quick Start**

### **Prerequisites**
- AWS Account with CLI configured
- Node.js 18+
- NewsAPI and Finnhub API keys

### **1. Deploy Backend Services**

```bash
# Clone repository
git clone <repository-url>
cd news-mvp

# Deploy each service
cd services/auth-service
npm install
zip -r auth-service.zip .
# Upload to AWS Lambda via console

cd ../user-management-service
npm install
zip -r user-management-service.zip .
# Upload to AWS Lambda via console

# Repeat for news-aggregation-service and email-service
```

### **2. Configure AWS Resources**

```bash
# Create DynamoDB tables
aws dynamodb create-table --table-name users-table --attribute-definitions AttributeName=email,AttributeType=S --key-schema AttributeName=email,KeyType=HASH --billing-mode PAY_PER_REQUEST

aws dynamodb create-table --table-name user-preferences-table --attribute-definitions AttributeName=email,AttributeType=S --key-schema AttributeName=email,KeyType=HASH --billing-mode PAY_PER_REQUEST

# Create S3 bucket for news cache
aws s3 mb s3://news-mvp-cache-[unique-id]

# Create SNS topic
aws sns create-topic --name news-content-updated
```

### **3. Set Environment Variables**

**For each Lambda function:**
```bash
USERS_TABLE=users-table
PREFERENCES_TABLE=user-preferences-table
S3_BUCKET=news-mvp-cache-[unique-id]
JWT_SECRET=[generate-secure-secret]
NEWSAPI_KEY=[your-newsapi-key]
FINNHUB_KEY=[your-finnhub-key]
SES_SENDER_EMAIL=[your-verified-email]
SNS_TOPIC_ARN=[your-sns-topic-arn]
NODE_ENV=production
```

### **4. Deploy Frontend**

```bash
cd frontend
npm install
npm run build

# Upload build/ contents to S3
aws s3 sync build/ s3://your-frontend-bucket --delete
```

## 📋 **API Documentation**

### **Authentication Service**
```http
POST /auth/register
POST /auth/login
GET  /auth/me
```

### **User Management Service**
```http
GET  /users/preferences
PUT  /users/preferences
GET  /users/profile
PUT  /users/profile
DELETE /users/account
```

### **Content Flow**
- News Aggregation runs automatically every 6 hours
- Email Service triggers via SNS when new content available
- Users receive personalized HTML digests based on their topic preferences

## 🎯 **Supported Topics**

- 🚀 **Crypto & Web3** - Bitcoin, Ethereum, DeFi, NFTs
- 🤖 **Artificial Intelligence** - ChatGPT, Machine Learning, Neural Networks
- 📈 **Stock Market** - Trading, Investment, Market Analysis
- 💻 **Tech News** - Startups, Silicon Valley, Product Launches
- 💳 **Banking & FinTech** - Digital Payments, Neobanks, Financial Innovation
- 🦄 **Startup World** - Venture Capital, Funding Rounds, Unicorns
- 🌱 **Climate Tech** - Renewable Energy, Sustainability, Green Innovation

## 💰 **Cost Structure**

### **AWS Free Tier Usage**
- **Lambda**: ~100 requests/month (1M free)
- **DynamoDB**: ~10GB storage (25GB free)
- **S3**: ~100MB storage (5GB free)
- **SES**: 200 emails/day (sandbox), 3K/month (production)
- **API Gateway**: ~500 calls/month (1M free)

**Estimated monthly cost after free tier: $5-15 for 1000 active users**

## 📊 **Performance & Scalability**

### **Current Capacity**
- **Users**: Scales to 10,000+ users with current architecture
- **News Processing**: 1000+ articles per hour
- **Email Delivery**: 200/day (sandbox), unlimited with SES production
- **API Response Time**: <200ms average

### **Scalability Features**
- **Auto-scaling Lambda functions**
- **DynamoDB on-demand pricing**
- **CloudFront global distribution**
- **Event-driven architecture** for loose coupling

## 🔒 **Security**

- **JWT-based authentication** with 24-hour expiration
- **Password hashing** with bcrypt (10 rounds)
- **CORS configuration** for secure cross-origin requests
- **IAM least-privilege** access for all services
- **Automatic email verification** via AWS SES
- **Environment variable** secrets management

## 📈 **Monitoring & Analytics**

### **Built-in Monitoring**
- **CloudWatch Logs** for all Lambda functions
- **API Gateway metrics** for request/response monitoring
- **DynamoDB metrics** for read/write capacity tracking
- **SES statistics** for email delivery rates

### **Key Metrics Tracked**
- User registration and retention rates
- Email delivery and open rates (future enhancement)
- News content relevance scores
- API response times and error rates

## 🚀 **Future Enhancements**

### **Phase 4: Analytics & Optimization**
- [ ] Email open/click tracking
- [ ] User engagement analytics
- [ ] Content recommendation engine
- [ ] A/B testing for email templates

### **Phase 5: Mobile & Social**
- [ ] React Native mobile app
- [ ] Social sharing features
- [ ] Push notifications
- [ ] User-generated content ratings

### **Phase 6: Advanced Features**
- [ ] AI-powered content summarization
- [ ] Multi-language support
- [ ] Premium subscription tiers
- [ ] Real-time breaking news alerts

## 🤝 **Contributing**

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## 📄 **License**

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

