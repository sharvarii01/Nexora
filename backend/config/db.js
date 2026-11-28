const mongoose = require('mongoose');

let MongoMemoryServer = null;
let mongod = null;
let isConnected = false;

const connectDB = async () => {
  if (isConnected && mongoose.connection.readyState === 1) return;

  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error('MONGODB_URI environment variable is not set in Vercel');
  }

  if (uri.includes('cluster.mongodb.net') && (uri.includes('user:pass') || uri.includes('<password>'))) {
    throw new Error('MONGODB_URI in Vercel still contains placeholder username/password. Replace with real MongoDB Atlas credentials.');
  }

  let finalUri = uri;

  // Use in-memory MongoDB only in development with a localhost URI
  if (process.env.NODE_ENV !== 'production' && uri.includes('localhost')) {
    try {
      const pkg = 'mongodb-memory-server';
      const mms = require(pkg);
      MongoMemoryServer = mms.MongoMemoryServer;
      console.log('🔄 Starting local In-Memory MongoDB server...');
      mongod = await MongoMemoryServer.create({
        instance: { launchTimeout: 60000 }
      });
      finalUri = mongod.getUri();
      console.log('✅ In-Memory MongoDB started at:', finalUri);
    } catch (e) {
      console.warn('⚠️  mongodb-memory-server not available, using URI as-is:', uri);
    }
  }

  await mongoose.connect(finalUri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  });

  isConnected = true;
  console.log(`✅ MongoDB Connected: ${mongoose.connection.host}`);
};

module.exports = connectDB;
