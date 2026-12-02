import { Schema, model, type InferSchemaType } from 'mongoose';

const departmentSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    description: { type: String, trim: true, default: '' },
  },
  { timestamps: true },
);

export type DepartmentFields = InferSchemaType<typeof departmentSchema>;
export const Department = model('Department', departmentSchema);
