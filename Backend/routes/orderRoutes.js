const express = require("express");
const jwt     = require("jsonwebtoken");
const router = express.Router();

const Order   = require("../models/Order");
const Product = require("../models/Product");
const Store   = require("../models/Store");
const auth    = require("../middleware/auth");
const { getShippingPrice } = require("../constants/algerianCities");

// ✦ regex للتحقق من رقم هاتف جزائري
const ALGERIAN_PHONE_REGEX = /^0[5-7][0-9]{8}$/;

// =============================
// CREATE ORDER (Public)
// =============================
router.post("/create", async (req, res) => {
  try {
    const {
      productId,       // ✦ الشراء المباشر (منتج واحد) — بقات كيما هي، ما تبدلتش
      quantity,
      color,           // ✦ اللون المختار — للشراء المباشر (منتج واحد) فقط
      size,            // ✦ المقاس المختار — للشراء المباشر (منتج واحد) فقط
      items,           // ✦ جديد — سلة بعدة منتجات: [{ productId, quantity, color, size }]
      customerName,
      phone,
      address,
      municipality,
      note,
      deliveryType,    // ✦ "home" | "stopdesk" — أي قيمة أخرى كتتحول لـ "home"
      // ✦ shippingPrice ماعادش كيتقرا من req.body — كنحسبوه سيرفر-سايد ديما من
      // shippingCity (شوف تحت). كان قبل أي حد يقدر يبعت shippingPrice: 0 أو حتى
      // رقم سالب مباشرة للـ API ويلاعب فـ totalPrice (نفس المشكل اللي تصلح
      // قبل مع أسعار المنتجات — دابا التوصيل زادة محسوب من مصدر موثوق).
      shippingCity,
      // ✦ totalPrice ماعادش كيتقرا من req.body — كنحسبوه سيرفر-سايد ديما (شوف تحت).
      // كان قبل التاجر/الزبون يقدر يبعت أي رقم من الفرونت ويتقبل كيف هو (تلاعب بالسعر).
    } = req.body;

    // ✦ التحقق من الحقول الإجبارية
    if (!customerName || !phone || !shippingCity) {
      return res.status(400).json({ message: "جميع الحقول الإجبارية مطلوبة ❌" });
    }

    // ✦ سعر التوصيل الحقيقي — من جدول الولايات على السيرفر، ماشي من الفرونت
    const resolvedShippingPrice = getShippingPrice(shippingCity);
    if (resolvedShippingPrice === null) {
      return res.status(400).json({ message: "الولاية المختارة غير صحيحة ❌" });
    }

    // ✦ التحقق من رقم الهاتف الجزائري
    const cleanPhone = phone.trim().replace(/\s/g, "");
    if (!ALGERIAN_PHONE_REGEX.test(cleanPhone)) {
      return res.status(400).json({
        message: "رقم الهاتف غير صحيح — أدخل رقم جزائري صحيح (مثال: 0550123456) ❌"
      });
    }

    // ✦ نبنيو لائحة عناصر موحدة — سواء جات من "items" (سلة) ولا productId مفرد (شراء مباشر)
    const rawItems = Array.isArray(items) && items.length
      ? items
      : (productId ? [{ productId, quantity: quantity || 1, color, size }] : []);

    if (!rawItems.length) {
      return res.status(400).json({ message: "لا توجد منتجات في الطلب ❌" });
    }

    // ✦ rollback — كي يفشل عنصر فنص الطريق (ستوك ماكفاش، متجر مختلف، منتج ماكاينش)،
    // نرجعو الستوك ديال العناصر اللي نقصناها قبلو فنفس الطلب (ماعندناش DB transactions
    // هنا — الستور ماشي replica set — فهاد rollback اليدوي هو البديل الآمن)
    const rollbackStock = (decremented) => Promise.all(
      decremented.map(it => Product.findByIdAndUpdate(it.productId, { $inc: { stock: it.quantity } }))
    );

    // ✦ نجيبو كل منتج، وننقصو الستوك ديالو بعملية atomic وحدة (check + decrement فـ query
    // واحدة) — هادشي كيمنع فعلا الـ race condition: كي جوج طلبات يجيو فنفس اللحظة على
    // آخر وحدة، غير وحدة منهم تنجح ($gte يمنع الثانية توصل للستوك السالب)
    const builtItems = [];
    const decremented = [];
    let storeId = null;
    for (const it of rawItems) {
      const product = await Product.findById(it.productId);
      if (!product) {
        await rollbackStock(decremented);
        return res.status(404).json({ message: "أحد المنتجات في طلبك لم يعد موجوداً ❌" });
      }
      const qty = Math.max(1, Number(it.quantity) || 1);

      // ✦ منتجات من متاجر مختلفة فنفس الطلب — ماعندهاش معنى، الطلب لازم يكون كامل ديال متجر واحد
      if (storeId && product.storeId.toString() !== storeId.toString()) {
        await rollbackStock(decremented);
        return res.status(400).json({ message: "لا يمكن الطلب بمنتجات من متاجر مختلفة في نفس الوقت ❌" });
      }

      const updatedProduct = await Product.findOneAndUpdate(
        { _id: product._id, stock: { $gte: qty } },
        { $inc: { stock: -qty } },
        { new: true }
      );
      if (!updatedProduct) {
        await rollbackStock(decremented);
        return res.status(400).json({ message: `عذراً، "${product.name}" نفد من المخزون 😔` });
      }
      decremented.push({ productId: product._id, quantity: qty });

      if (!storeId) storeId = product.storeId;
      builtItems.push({
        productId: product._id,
        name:      product.name,
        image:     product.images?.[0] || product.image || "",
        price:     product.currentPrice,
        quantity:  qty,
        color:     it.color || null,
        size:      it.size  || null,
      });
    }

    // ✦ نوع التوصيل — whitelist
    const resolvedDeliveryType = deliveryType === "stopdesk" ? "stopdesk" : "home";

    // ✦ مصدر الطلب: "dashboard" كيتقبل غير إلا كان التوكن ديال صاحب نفس المتجر
    let createdVia = "store";
    if (req.body.createdVia === "dashboard") {
      try {
        const h = req.header("Authorization");
        if (h && h.startsWith("Bearer ")) {
          const decoded    = jwt.verify(h.split(" ")[1], process.env.JWT_SECRET);
          const ownerStore = await Store.findOne({ owner: decoded.id });
          if (ownerStore && ownerStore._id.toString() === storeId.toString()) createdVia = "dashboard";
        }
      } catch { /* توكن غير صالح → نعتبروه طلب عادي من المتجر */ }
    }

    // ✦ السعر الإجمالي كيتحسب هنا برك، من أسعار المنتجات الحقيقية فالداتابيز — ماشي من رقم جاي من الفرونت
    const itemsTotal = builtItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
    const finalShippingPrice = resolvedShippingPrice;
    const computedTotal = itemsTotal + finalShippingPrice;

    // ✦ إنشاء الطلب — items هو المصدر الأساسي، productId/quantity كيتولدو من أول عنصر للتوافق القديم
    let order;
    try {
      order = new Order({
        items:        builtItems,
        productId:    builtItems[0].productId,
        quantity:     builtItems[0].quantity,
        customerName,
        phone:         cleanPhone,
        address:       address || "",
        municipality:  municipality || "",
        note:          note || "",
        deliveryType:  resolvedDeliveryType,
        createdVia,
        shippingCity,
        shippingPrice: finalShippingPrice,
        totalPrice:    computedTotal,
        storeId,
        status:        "pending",
      });
      await order.save();
    } catch (saveError) {
      // ✦ إذا فشل حفظ الطلب بعد ما نقصنا الستوك، نرجعوه (rollback) — بلا هاد try/catch
      // كان الستوك يبقى منقوص لطلب ماتسجلش خالص
      await rollbackStock(decremented);
      throw saveError;
    }

    res.status(201).json({
      message: "تم تسجيل طلبك بنجاح ✅",
      order,
    });

  } catch (error) {
    console.error("Error creating order:", error);
    res.status(500).json({ message: "خطأ في السيرفر ❌" });
  }
});

// =============================
// GET MY ORDERS (Protected)
// =============================
router.get("/my-orders", auth, async (req, res) => {
  try {
    const store = await Store.findOne({ owner: req.user.id });
    if (!store) {
      return res.status(404).json({ message: "المتجر غير موجود ❌" });
    }

    const orders = await Order.find({ storeId: store._id })
      .sort({ createdAt: -1 })
      .populate("productId", "name currentPrice image images")
      .lean();

    // ✦ الصورة الحالية لكل منتج — احتياط إذا الصورة المحفوظة فالطلب فارغة ولا مكسورة
    const ids = orders.flatMap(o => (o.items || []).map(it => it.productId));
    const products = await Product.find({ _id: { $in: ids }, storeId: store._id })
      .select("image images").lean();
    const imageById = new Map(products.map(p => [String(p._id), p.images?.[0] || p.image || ""]));
    orders.forEach(o => (o.items || []).forEach(it => {
      it.currentImage = imageById.get(String(it.productId)) || "";
    }));

    res.status(200).json(orders);

  } catch (error) {
    console.error("Error fetching orders:", error);
    res.status(500).json({ message: "خطأ في السيرفر ❌" });
  }
});

// =============================
// GET STORE ANALYTICS (Protected)
// =============================
router.get("/analytics", auth, async (req, res) => {
  try {
    const store = await Store.findOne({ owner: req.user.id });
    if (!store) {
      return res.status(404).json({ message: "المتجر غير موجود ❌" });
    }

    const storeId = store._id;
    const totalProducts = await Product.countDocuments({ storeId });
    const orders        = await Order.find({ storeId });

    const totalOrders    = orders.length;
    const pendingOrders  = orders.filter(o => o.status === "pending").length;
    const cancelledOrders = orders.filter(o => o.status === "cancelled").length;

    const totalRevenue = orders
      .filter(o => o.status === "delivered")
      .reduce((sum, o) => sum + (o.totalPrice || 0), 0);

    res.status(200).json({
      totalProducts,
      totalOrders,
      pendingOrders,
      totalRevenue,
      cancelledOrders, // ✦ جديد — Day 12 سنعرضها في الداشبورد
    });

  } catch (error) {
    console.error("Error in analytics:", error.message);
    res.status(500).json({ message: "خطأ في السيرفر ❌" });
  }
});

// =============================
// UPDATE ORDER STATUS (Protected)
// =============================
router.put("/update-status/:id", auth, async (req, res) => {
  try {
    const { status } = req.body;

    const allowedStatuses = ["pending", "shipped", "delivered", "cancelled"];
    if (!status || !allowedStatuses.includes(status)) {
      return res.status(400).json({ message: "الحالة المرسلة غير صالحة ❌" });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "الطلب غير موجود ❌" });
    }

    const store = await Store.findOne({ owner: req.user.id });
    if (!store) {
      return res.status(404).json({ message: "المتجر غير موجود ❌" });
    }

    if (order.storeId.toString() !== store._id.toString()) {
      return res.status(403).json({ message: "غير مصرح لك بهذا الإجراء ⛔" });
    }

    // ✦ statusFlow — يمنع التراجع في الحالة
    const statusFlow = {
      pending:   ["shipped", "cancelled"],
      shipped:   ["delivered", "cancelled"],
      delivered: [],
      cancelled: [],
    };

    const allowedNext = statusFlow[order.status] || [];
    if (!allowedNext.includes(status)) {
      return res.status(400).json({
        message: `لا يمكن تغيير الحالة من "${order.status}" إلى "${status}" ❌`
      });
    }

    // ✦ تحديث atomic: ينجح غير إذا الحالة مازالت كيما قريناها
    // (بلاها، طلبين "إلغاء" فنفس اللحظة يرجعو المخزون مرتين)
    const changes = { status };
    if (order.status === "pending" && status === "shipped") {
      changes.confirmedBy = order.assignee || "Owner";
    }

    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status },
      { $set: changes },
      { new: true }
    );
    if (!updated) {
      return res.status(409).json({ message: "تغيرت حالة الطلب، حدّث الصفحة ❌" });
    }

    // ✦ إذا تم إلغاء الطلب — نرجع المخزون لكل منتج فالطلب
    if (status === "cancelled") {
      const restoreItems = updated.items?.length
        ? updated.items
        : (updated.productId ? [{ productId: updated.productId, quantity: updated.quantity || 1 }] : []);
      await Promise.all(
        restoreItems.map(it => Product.findByIdAndUpdate(it.productId, { $inc: { stock: it.quantity } }))
      );
    }

    res.status(200).json({
      message: "تم تحديث حالة الطلب ✅",
      order: updated,
    });

  } catch (error) {
    console.error("Error updating order status:", error.message);
    res.status(500).json({ message: "خطأ في السيرفر ❌" });
  }
});

// =============================
// ASSIGN ORDER (Protected)
// =============================
router.put("/assign/:id", auth, async (req, res) => {
  try {
    const raw = typeof req.body.assignee === "string" ? req.body.assignee.trim() : "";

    const store = await Store.findOne({ owner: req.user.id }).select("+teamMembers");
    if (!store) return res.status(404).json({ message: "المتجر غير موجود ❌" });

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "الطلب غير موجود ❌" });
    if (order.storeId.toString() !== store._id.toString()) {
      return res.status(403).json({ message: "غير مصرح لك بهذا الإجراء ⛔" });
    }

    let name = "";
    if (raw) {
      const member = (store.teamMembers || []).find(m => m.name.toLowerCase() === raw.toLowerCase());
      if (!member) return res.status(400).json({ message: "هذا العضو غير موجود في الفريق ❌" });
      name = member.name;
    }

    order.assignee = name;
    await order.save();

    res.status(200).json({ message: "تم تعيين المسؤول ✅", order });
  } catch (error) {
    console.error("Error assigning order:", error.message);
    res.status(500).json({ message: "خطأ في السيرفر ❌" });
  }
});

// =============================
// TEAM MEMBERS (Protected)
// =============================
const MAX_TEAM = 20;

router.get("/team", auth, async (req, res) => {
  try {
    const store = await Store.findOne({ owner: req.user.id }).select("+teamMembers");
    if (!store) return res.status(404).json({ message: "المتجر غير موجود ❌" });
    res.status(200).json(store.teamMembers || []);
  } catch (error) {
    console.error("Error fetching team:", error.message);
    res.status(500).json({ message: "خطأ في السيرفر ❌" });
  }
});

router.post("/team", auth, async (req, res) => {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    if (!name || name.length > 40) {
      return res.status(400).json({ message: "اسم العضو غير صالح ❌" });
    }

    const store = await Store.findOne({ owner: req.user.id }).select("+teamMembers");
    if (!store) return res.status(404).json({ message: "المتجر غير موجود ❌" });

    const members = store.teamMembers || [];
    if (members.length >= MAX_TEAM) {
      return res.status(400).json({ message: "وصلت للحد الأقصى من الأعضاء ❌" });
    }
    if (members.some(m => m.name.toLowerCase() === name.toLowerCase())) {
      return res.status(400).json({ message: "هذا العضو موجود مسبقاً ❌" });
    }

    store.teamMembers.push({ name });
    await store.save();

    res.status(201).json(store.teamMembers);
  } catch (error) {
    console.error("Error adding team member:", error.message);
    res.status(500).json({ message: "خطأ في السيرفر ❌" });
  }
});

router.delete("/team/:memberId", auth, async (req, res) => {
  try {
    const store = await Store.findOne({ owner: req.user.id }).select("+teamMembers");
    if (!store) return res.status(404).json({ message: "المتجر غير موجود ❌" });

    store.teamMembers = (store.teamMembers || []).filter(m => m._id.toString() !== req.params.memberId);
    await store.save();

    res.status(200).json(store.teamMembers);
  } catch (error) {
    console.error("Error removing team member:", error.message);
    res.status(500).json({ message: "خطأ في السيرفر ❌" });
  }
});

module.exports = router;