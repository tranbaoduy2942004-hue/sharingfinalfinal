import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import {
    register,
    getUserList,
    getUserById,
    searchUsersByName,
    changePassword,
    updateUser
} from '../controllers/userController.js';

const router = express.Router();

router.post('/', register);

router.use(verifyToken);

router.get('/list', getUserList);
router.get('/search', searchUsersByName);
router.get('/:id', getUserById);
router.post('/change-password', changePassword);
router.put('/:id', updateUser);


export default router;
