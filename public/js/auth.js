// ===== Auth (API-based) =====
const Auth = {
    signup(payload) {
      // payload: { name, email, phone, password, role }
      return Api.signup(payload)
        .then(res => {
          Api.setToken(res.token);
          return { ok: true, user: res.user };
        })
        .catch(err => ({ ok: false, error: err.message }));
    },
  
    login(email, password) {
      return Api.login({ email, password })
        .then(res => {
          Api.setToken(res.token);
          return { ok: true, user: res.user };
        })
        .catch(err => ({ ok: false, error: err.message }));
    },
  
    async restore() {
      if (!Api.getToken()) return null;
      try {
        const { user } = await Api.me();
        return user;
      } catch {
        Api.clearToken();
        return null;
      }
    },
  
    logout() {
      Api.clearToken();
    }
  };