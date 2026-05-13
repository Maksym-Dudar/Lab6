const bcrypt = require('bcrypt');
const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const { findUserByEmail, findUserById } = require('../models/store');

passport.use(new LocalStrategy(
  { usernameField: 'email', passwordField: 'password' },
  async (email, password, done) => {
    try {
      const user = findUserByEmail(email);
      if (!user) return done(null, false, { message: 'Невірний email або пароль.' });

      const passwordsMatch = await bcrypt.compare(password, user.passwordHash);
      if (!passwordsMatch) return done(null, false, { message: 'Невірний email або пароль.' });

      return done(null, user);
    } catch (error) {
      return done(error);
    }
  }
));

passport.serializeUser((user, done) => done(null, user.id));

passport.deserializeUser((id, done) => {
  try {
    const user = findUserById(id);
    if (!user) return done(null, false);
    return done(null, user);
  } catch (error) {
    return done(error);
  }
});

module.exports = passport;
