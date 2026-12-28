import * as Joi from 'joi';

export const registerSchema = Joi.object({
  firebaseIdToken: Joi.string().required().messages({
    'any.required': 'Firebase ID token is required',
    'string.empty': 'Firebase ID token is required',
  }),
});
