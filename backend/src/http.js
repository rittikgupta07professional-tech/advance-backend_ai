import {isValidObjectId} from 'mongoose';
import {z} from 'zod';



export class HttpError extends Error{
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

export const id = z.string().refine((v) => isValidObjectId(v), 'Not a valid id');
export const date = z.string().regex(/^\d{4}-\d{2}-d(2)$/, 'YYYY-MM-DD');

//this function returns clean data and throw error 400 the form can show
export function check(schema, data) {
   const result = schema.safeParse(data ?? {});
   if (result.success) {
    return result.data;
   }
   const [issue] = result.error.issues;
   throw new HttpError(400, issue.path.length? `${issue.path.join('.')}: ${issue.message}` : issue.message);
}

//find it or 404
export const found = async (query, what) => {
    const doc = await query;
    if(!doc) throw new HttpError(404, `${what} not found`);
    return doc;
}


export const errorHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.name === "CastError") return res.status(400).json({message: "Not a valid id"});
    if (err.code === 11000) return res.status(409).json({message: duplicateMessage(err)});
    if (err.status && err.status < 500) return res.status(err.status).json({message: err.message});
    console.error(err);
    res.status(500).json('Something broke on the server');
}

function duplicateMessage(err){
    const keys = Object.keys(err.keyPattern ?? {});
    if (keys.includes("email")) return "The email is already in use";
    if (keys.includes("teacher") && keys.includes("period")) return "The teacher already has class in this period";
    if (keys.includes("room") && keys.includes("period")) return "The room already taken in this period";
    if (keys.includes("class") && keys.includes("period")) return "The class already has lesson in this period";
    if (keys.includes("name")) return "The name is already in use";
    return "That already exists";
}

