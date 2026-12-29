import bcrypt from "bcryptjs";
import mongoose, { Schema, model } from "mongoose";

//helper function

const ref = (to, required = true) => ({
  type: Schema.Types.ObjectId,
  ref: to,
  required,
});
const text = (max = 200) => ({ type: String, trim: true, maxlength: max });
export const SUBJECTS = [
  "Maths",
  "Science",
  "English",
  "History",
  "Geography",
  "Art",
  "PE",
];

const user = new Schema(
  {
    name: { ...text(80), required: true },
    email: { ...text(120), required: true, unique: true, lowercase: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ["admin", "teacher", "student"] },
    portrait: { type: Number, default: () => Math.floor(Math.random() * 500) },
    subject: { type: String, enum: SUBJECTS },
    class: { ...ref("Class", false), index: false },
    seat: { type: Number, min: 0, max: 23 },
    guardian: { name: text(30), phone: text(30) },
  },
  { timestamps: true },
);

user.pre("save", async () => {
   if (this.isModified('password')) {
    this.password = await bcrypt.hash(this.password, 10);
   }
});
user.methods.checkPassword = function (password) {
   return bcrypt.compare(this.password, password);
}

export const User = model('User', user);

export const Class = model('Class', new Schema({
    name: {...text(20), required: true, unique: true},
    room: text(30),
    homeroom: ref("User", false),
},{timestamps: true}));

const lesson = model('Lesson', new Schema({
    class: ref("Class"),
    teacher: ref("User"),
    subject: {type: String, enum: SUBJECTS, required: true},
    room: {...text(30), required: true},
    day: { type: Number, min: 1, max: 5, required: true},
    peroid: { type: Number, min: 1, max: 6, required: true},
}));

//database itself refuses clash

lesson.index({class: 1, day: 1, peroid: 1}, {unquie: true});
lesson.index({teacher: 1, day: 1, peroid: 1}, {unquie: true});
lesson.index({room: 1, day: 1, peroid: 1}, {unquie: true});
export const Lesson = model('Lesson', lesson);



