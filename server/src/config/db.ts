import mongoose from 'mongoose';

/**
 * Opens the MongoDB connection used by every Mongoose model.
 * `strictQuery` makes Mongoose drop filter keys that are not in the schema,
 * which is one more guard against NoSQL-injection style queries.
 */
export const connectDB = async (uri: string): Promise<void> => {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  console.log(`✅ MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
};

export const disconnectDB = async (): Promise<void> => {
  await mongoose.disconnect();
};
