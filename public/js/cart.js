// ===== Cart (API-backed) =====
const Cart = {
    items: [],
    itemTotal: 0,
    deliveryFee: 0,
    taxes: 0,
    grandTotal: 0,
  
    async refresh() {
      try {
        const data = await Api.getCart();
        this.items = data.items;
        this.itemTotal = data.itemTotal;
        this.deliveryFee = data.deliveryFee;
        this.taxes = data.taxes;
        this.grandTotal = data.grandTotal;
        return data;
      } catch (e) {
        console.error("Cart refresh failed:", e);
        return null;
      }
    },
  
    async add(menuItemId, replace = false) {
      try {
        await Api.addToCart(menuItemId, replace);
        await this.refresh();
        return { ok: true };
      } catch (err) {
        if (err.data && err.data.error === "CART_RESTAURANT_CONFLICT") {
          if (confirm(err.data.message)) return this.add(menuItemId, true);
          return { ok: false, cancelled: true };
        }
        return { ok: false, error: err.message };
      }
    },
  
    async updateQty(menuItemId, delta) {
      await Api.updateCartQty(menuItemId, delta);
      await this.refresh();
    },
  
    async remove(menuItemId) {
      await Api.removeFromCart(menuItemId);
      await this.refresh();
    },
  
    async clear() {
      await Api.clearCart();
      await this.refresh();
    },
  
    count() {
      return this.items.reduce((s, i) => s + i.quantity, 0);
    }
  };