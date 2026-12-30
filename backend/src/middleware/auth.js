import jwt from 'jsonwebtoken';
import {config} from '../config.js';
import {HttpError} from '../http.js';
import {Lesson, Class, User} from '../models/index.js'



const WEEK = 7 * 24 * 60 * 60 * 1000;
const cookie = {httpOnly: true, sameSite: "lax", secure: config.production, path : "/"};

export function signIn(res, user){
    const token = jwt.sign({sub: String(user._id)}, config.jwtSecret, {expiresIn: "7d", algorithm: "HS256"});
    res.cookie("token", token, {...cookie, maxAge: WEEK});
}

export const signOut = (res) => res.clearCookie("token", cookie);

//who are you?
export async function auth(req, res, next) {
    let payload;

    try {
        payload = jwt.verify(
            req.cookies?.token ?? '',
            config.jwtSecret,
            { algorithms: ['HS256'] }
        );
    } catch (error) {
        throw new HttpError(401, 'Please Sign In');
    }

    req.user = await User.findById(payload.sub)
        .populate('class', 'name room');

    if (!req.user) {
        throw new HttpError(401, 'Please Sign In');
    }

    next();
}

//Is your role allowed here
export function allow(...roles){
    return (req, res, next) => {
       if(!roles.includes(req.user.role)) throw new HttpError(403, "You don't have access to this");
       next();
    }
}

//Is this class yours
export async function teaches(user, classId) {
    if (user.role === "admin") return true;

    return Boolean(
        (await Lesson.exists({
            teacher: user._id,
            class: classId
        })) ||
        (await Class.exists({
            _id: classId,
            homeroom: user._id
        }))
    );
}
//throws error if no
export async function mustTeach(user, classId){
    if (!(await teaches(user, classId))) throw new HttpError(403, "You don't teach this class");
}

export async function maySee(user, student){
    if(user._id.equals(student._id)) return;
    await mustTeach(user, student.class?._id ?? student.class);
}


