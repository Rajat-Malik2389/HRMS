import { Schema, model } from 'mongoose';

/**
 * A tiny collection used to generate sequential numbers (EMP0001, EMP0002...).
 * `findOneAndUpdate` with `$inc` is atomic in MongoDB, so two HR users adding
 * employees at the same moment can never get the same code.
 */
const counterSchema = new Schema({
  _id: { type: String, required: true }, // counter name, e.g. "employeeCode"
  seq: { type: Number, default: 0 },
});

const Counter = model('Counter', counterSchema);

export const nextSequence = async (name: string): Promise<number> => {
  const counter = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }, // create the counter the first time it is used
  );
  return counter.seq;
};

/** Formats a number as an employee code: 7 → "EMP0007". */
export const nextEmployeeCode = async (): Promise<string> =>
  `EMP${String(await nextSequence('employeeCode')).padStart(4, '0')}`;
