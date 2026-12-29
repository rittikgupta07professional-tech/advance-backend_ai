import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { check, HttpError } from '../http.js';
import { auth, signIn, signOut } from '../middleware/auth.js';
import {User} from '../models/index.js'



export const router = Router();

export const publicUser = (u) => ({
    id: u._id,
    name: u.name,
    email: u.email,
    role: u.role,
    portrait: u.portrait,
    subject: u.subject,
    class: u.class,
});

const slowDown = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    message: {message: 'To many tries. Wait a few minutes'},
})

router.post("/login", slowDown, async (req, res) => {
    const {email, password} = check(z.object({email: z.email(), password: z.string().min(1).max(200)}), req.body);
    const user = await User.findOne({email: email.toLowerCase()}).select('+password').populate('class', 'name room')
    if (!user || !(await user.checkPassword(password))) throw new HttpError(401, 'Wrong email or password');
    signIn(res, user);
    res.json(publicUser(user));
})

router.post('./logout', (req, res) => {
    signOut(res);
    res.status(204).end();
})

router.get('/me', auth, (req, res) => {
    res.json(publicUser(req.user));
})


