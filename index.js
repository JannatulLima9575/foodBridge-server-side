const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
require("dotenv").config();
const cookieParser = require("cookie-parser");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const jwt = require("jsonwebtoken");
const admin = require("firebase-admin");

dotenv.config();

const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

const port = process.env.PORT || 3000;
const app = express();

// ✅ Middleware
const corsOptions = {
  origin: ["http://localhost:5173", "http://localhost:5174", "https://foodbridge-d530a.web.app"],
  credentials: true,
};


app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());

app.use((req, res, next) => {
  res.removeHeader("Cross-Origin-Opener-Policy");
  next();
});

// ✅ Firebase Admin setup
const decodedKey = Buffer.from(process.env.FB_SERVICE_KEY, "base64").toString("utf8");
const serviceAccount = JSON.parse(decodedKey);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

// ✅ MongoDB setup
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.zmzpu5s.mongodb.net/?retryWrites=true&w=majority`;
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

// ✅ JWT middleware function
function verifyJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).send({ message: "Unauthorized access" });

  const token = authHeader.split(" ")[1];
  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).send({ message: "Forbidden access" });
    req.user = decoded;
    next();
  });
}

    // ✅ JWT route


// ✅ Home route
app.get("/", (req, res) => {
  res.send("FoodBridge Server is Running");
});

// start 
async function run() {
  try {
    const db = client.db("foodbridge");
    const usersCollection = db.collection("users");
    const donationsCollection = db.collection("donations");
    const charityRequestsCollection = db.collection("charityRequests");
    const paymentsCollection = db.collection("payments");
    const favoritesCollection = db.collection("favorites");
    const reportsCollection = db.collection("reports");
    const transactions = db.collection("transactions");
    const requestsCollection = db.collection("donationRequests");
    const reviewsCollection = db.collection("reviews");




    app.post("/jwt", async (req, res) => {
      const { email,name } = req.body;
      console.log("JWT request received for email:", email, "and name:", name);
      if (!email) {
        return res.status(400).send({ message: "Email is required" });
      }

      const user = await usersCollection.findOne({ email:email });
      if (!user) {
        await usersCollection.insertOne({ email:email,name:name, role: "user" });
      }

      const token = jwt.sign(
        {
          email: user.email,
          role: user.role || "user",
        },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
      );

      res.send({ token:token, role:user.role || "user" });
    });

    // ✅ Example protected route
    app.get("/users", verifyJWT, async (req, res) => {
      const result = await usersCollection.find().toArray();
      res.send(result);
    });

    app.post("/users", async (req, res) => {
      const user = req.body;
      // check if user already exists
      const existingUser = await usersCollection.findOne({ email: user.email });
      if (existingUser) {
        return res.send({ message: "user already exists" });
      }

      // assign role based on email
/*       if (user.email === process.env.ADMIN_EMAIL) {
        user.role = "admin";
      } else if (user.email === process.env.RESTAURANT_EMAIL) {
        user.role = "restaurant";
      } else if (user.email === process.env.CHARITY_EMAIL) {
        user.role = "charity";
      } else { */
        user.role = "user"; // default role

      const result = await usersCollection.insertOne(user);
      res.send(result);
    });

    // ✅ AUTH - Single user
    app.get("/users/:email", async (req, res) => {
      const user = await usersCollection.findOne({ email: req.params.email });
      if (!user) return res.status(404).json({ message: "User not found" });
      res.send(user);
    });

    // ✅ Role check routes
    app.get("/users/admin/:email", async (req, res) => {
      console.log(req.params.email);

      const user = await usersCollection.findOne({ email: req.params.email });
      console.log(user);
      res.send({ admin: user?.role === "admin" });
    });
    app.get("/users/restaurant/:email", async (req, res) => {
      const user = await usersCollection.findOne({ email: req.params.email });
      res.send({ restaurant: user?.role === "restaurant" });
    });
    app.get("/users/charity/:email", async (req, res) => {
      const user = await usersCollection.findOne({ email: req.params.email });
      res.send({ charity: user?.role === "charity" });
    });

    // ✅ User management (Admin)
    // app.get("/users", async (req, res) => {
    //   const result = await usersCollection.find().toArray();
    //   res.send(result);
    // });

    app.put("/users/role/:email", async (req, res) => {
      const email = req.params.email;
      const { role } = req.body;
      const result = await usersCollection.updateOne(
        { email },
        { $set: { role } }
      );
      res.send(result);
    });

    app.delete("/users/:email", async (req, res) => {
      const email = req.params.email;
      const result = await usersCollection.deleteOne({ email });
      res.send(result);
    });

    // ✅ Register
    app.post("/auth/register", async (req, res) => {
      const { name, email, password, image } = req.body;
      const exists = await usersCollection.findOne({ email });
      if (exists) return res.status(400).json({ message: "User already exists" });
      const hashed = await bcrypt.hash(password, 10);
      const result = await usersCollection.insertOne({ name, email, password: hashed, image, role: "user" });
      res.status(201).json(result);
    });

    // ✅ Login
    app.post("/auth/login", async (req, res) => {
      const { email, password } = req.body;
      const user = await usersCollection.findOne({ email });
      if (!user) return res.status(404).json({ message: "User not found" });
      const match = await bcrypt.compare(password, user.password);
      if (!match) return res.status(400).json({ message: "Invalid credentials" });
      const token = jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "7d" });
      res.send({ token, user });
    });

    // ✅ Donations
    app.get("/donations", async (req, res) => {
      const result = await donationsCollection.find().sort({ createdAt: -1 }).toArray();
      res.send(result);
    });

    app.post("/donations", async (req, res) => {
      const donation = {
        ...req.body,
        status: "Pending",
        isApproved: false,
        isFeatured: false,
        createdAt: new Date(),
      };
      const result = await donationsCollection.insertOne(donation);
      res.status(201).json(result);
    });

app.put("/donations/:id", async (req, res) => {
  const { id } = req.params;
  const updateData = { ...req.body };

  // Remove _id if it exists in the request body
  delete updateData._id;

  try {
    const result = await donationsCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: updateData }
    );
    res.send(result);
  } catch (error) {
    console.error("Failed to update donation:", error);
    res.status(500).send({ message: "Internal Server Error" });
  }
});


    app.delete("/donations/:id", async (req, res) => {
      const result = await donationsCollection.deleteOne({ _id: new ObjectId(req.params.id) });
      res.send(result);
    });

    // ✅ Example: Express route for approving donation
    app.patch('/donations/:id/approve', async (req, res) => {
      const id = req.params.id;
      const filter = { _id: new ObjectId(id) };
      const updateDoc = {
        $set: {
          status: 'Approved',
        },
      };
      const result = await donationsCollection.updateOne(filter, updateDoc);
      res.send(result);
    });

    // ✅ Feature donation
    app.patch("/donations/:id/feature", async (req, res) => {
      const result = await donationsCollection.updateOne(
        { _id: new ObjectId(req.params.id) },
        { $set: { isFeatured: true } }
      );
      res.send(result);
    });

    // ✅ Homepage: featured donations
    app.get("/featured-donations", async (req, res) => {
      const donations = await donationsCollection
        .find({ isFeatured: true, isApproved: true })
        .sort({ createdAt: -1 })
        .limit(4)
        .toArray();
      res.send(donations);
    });
    // Approve donation by ID
    app.patch('/donations/approve/:id', async (req, res) => {
      const id = req.params.id;
      const filter = { _id: new ObjectId(id) };
      const updateDoc = {
        $set: {
          status: 'approved',
          isApproved: true // ✅ Add this line to update isApproved field
        },
      };
      const result = await donationsCollection.updateOne(filter, updateDoc);
      res.send(result);
    });

      app.get("/donations/verified", async (req, res) => {
  try {
    console.log("Fetching verified donations...");
    const verified = await donationsCollection.find({ status: 'approved',_id: { $exists: true } }).sort({ createdAt: -1 }).toArray(); 
    console.log("Verified donations fetched successfully:", verified);
    res.send(verified);
  } catch (error) {
    console.error("Failed to get verified donations:", error);
    res.status(500).send({ message: "Internal Server Error" });
  }
}); 

       app.get("/donations/:id", async (req, res) => {
       const id = req.params.id;
       console.log("Fetching donation with ID:", id);
      if (!ObjectId.isValid(id)) {  
        return res.status(400).json({ message: "Invalid donation ID" });
      }
       const donation = await donationsCollection.findOne({ _id: new ObjectId(id) });
      if (!donation) return res.status(404).json({ message: "Donation not found" });
      res.send(donation); 
    });  

// ✨ Add right after all other "donations" GET routes


app.patch("/donations/feature/:id", async (req, res) => {
  const { id } = req.params;
  const result = await donationsCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { isFeatured: true } }
  );
  res.send(result);
});


// // Approve role request
// app.patch('/role-requests/approve/:id', async (req, res) => {
//   const id = req.params.id;
//   const { role, email, status } = req.body;

//   try {
//     // Update user role, remove requestedRole, update status
//     const filter = { _id: new ObjectId(id) };
//     const updateDoc = {
//       $set: { role: role, status: status },
//       $unset: { requestedRole: "" },
//     };
//     const result = await usersCollection.updateOne(filter, updateDoc);

//     res.send(result);
//   } catch (error) {
//     console.error(error);
//     res.status(500).send({ message: 'Failed to approve role request' });
//   }
// });

// // Reject role request
// app.patch('/role-requests/:id', async (req, res) => {
//   const id = req.params.id;
//   const { status } = req.body;

//   try {
//     const result = await usersCollection.updateOne(
//       { _id: new ObjectId(id) },
//       { $set: { status: status } }
//     );
//     res.send(result);
//   } catch (error) {
//     console.error(error);
//     res.status(500).send({ message: 'Failed to reject role request' });
//   }
// });



    // ✅ Charity Requests
    app.post("/charityRequests", async (req, res) => {
      const data = { ...req.body, status: "Pending", createdAt: new Date() };
      const check= await charityRequestsCollection.findOne({ charityEmail: data.charityEmail,donationId: data.donationId });
      if (check) {
        return res.status(400).json({ message: "You already have a pending or approved request." });
      }
      const result = await charityRequestsCollection.insertOne(data);
      res.status(201).json(result);
    });
    // ✅ delete My Charity Requests
    app.delete("/myCharityRequests/:id", async (req, res) => {
      const id = req.params.id;
      if (!ObjectId.isValid(id)) {  
        return res.status(400).json({ message: "Invalid request ID" });
      }
      console.log("Deleting charity request with ID:", id);
      
      const result = await charityRequestsCollection.deleteOne({ _id: new ObjectId(id) });
      if (result.deletedCount === 0) {  
        return res.status(404).json({ message: "Request not found" });
      }
      res.send(result);
    });
  app.patch("/charityRequests/:id", async (req, res) => {
      const id = req.params.id;
      const { status } = req.body;
      if (!ObjectId.isValid(id)) {  
        return res.status(400).json({ message: "Invalid request ID" });
      }
      const result = await charityRequestsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status:status, acceptedAt: new Date() } }
      );
      if (result.modifiedCount === 0) {
        return res.status(404).json({ message: "Request not found or already accepted" });
      }
      res.send(result);
    });

    app.get("/myCharityRequests", async (req, res) => {
      const email = req.query.email;
      if (!email) return res.status(400).json({ message: "Email is required" });
      const charityRequests = await charityRequestsCollection.find({ charityEmail: email }).sort({ createdAt: -1 }).toArray();
      if (!charityRequests || charityRequests.length === 0) {
        return res.status(404).json({ message: "No charity requests found for this email" });
      }
      const ids= charityRequests.map((d) => d.donationId.toString());
      const donations = await donationsCollection.find({ _id: { $in: ids.map(id => new ObjectId(id)) } }).toArray();
      const marge= charityRequests.map((request) => {
        const donation = donations.find(d => d._id.toString() === request.donationId.toString());
        return {  
          ...donation,...request
        };
      });
      res.send(marge);
    });

    app.get("/charityRequests", async (req, res) => {

      const charityRequests = await charityRequestsCollection.find({}).sort({ createdAt: -1 }).toArray();
        if (!charityRequests || charityRequests.length === 0) {
        return res.status(404).json({ message: "No charity requests found for this email" });
      }
      const ids= charityRequests.map((d) => d.donationId.toString());
      const donations = await donationsCollection.find({ _id: { $in: ids.map(id => new ObjectId(id)) } }).toArray();
      const marge= charityRequests.map((request) => {
      const donation = donations.find(d => d._id.toString() === request.donationId.toString());
        return {  
          ...donation,...request
        };
      });
      res.send(marge);
    });


     /// This path is Working///

    // ✅ Payments
    app.post("/create-payment-intent", async (req, res) => {
      const amountInCents = req.body.amountInCents;
      const paymentIntent = await stripe.paymentIntents.create({
        amount: amountInCents,
        currency: 'usd',
        payment_method_types: ['card'],
      });
      res.json({ clientSecret: paymentIntent.client_secret });
    });

    // ✅ Record Payment route
    app.post("/payments", async (req, res) => {
      const payment = req.body;

      try {
        const result = await paymentsCollection.insertOne({
          ...payment,
          createdAt: new Date(),
          status: 'pending',
        });

        res.send(result);
      } catch (error) {
        console.error('Error saving payment:', error);
        res.status(500).json({ error: error.message });
      }
    });

    // ✅ Get Payments for user (optional)
    app.get("/payments", async (req, res) => {
      const email = req.query.email;

      try {
        const query = email ? { email } : {};
        const payments = await paymentsCollection.find(query).toArray();
        res.send(payments);
      } catch (error) {
        console.error('Error fetching payments:', error);
        res.status(500).json({ error: error.message });
      }
    });


                    /// This path is Working///
    // ✅ Donation Reports
    app.post("/reports", async (req, res) => {
      const report = req.body;
      const result = await reportsCollection.insertOne(report);
      res.send(result);
    });
    app.get("/reports", async (req, res) => {
      const reports = await reportsCollection.find().toArray();
      res.send(reports);
    });

    app.delete("/reports/by-donation/:id", async (req, res) => {
      const donationId = req.params.id;
      const result = await reportsCollection.deleteMany({ donationId });
      res.send(result);
    });


    // CharityRoleRequestRoutes.js
    app.post('/', verifyJWT, async (req, res) => {
      const { email, organizationName, mission, transactionId } = req.body;

      const existing = await db.collection('charityRequests').findOne({ email, status: { $in: ['Pending', 'Approved'] } });
      if (existing) return res.status(400).json({ message: 'You already have a pending or approved request.' });

      const newRequest = {
        email,
        organizationName,
        mission,
        transactionId,
        status: 'Pending',
        date: new Date(),
      };

      await db.collection('charityRequests').insertOne(newRequest);

      // Save transaction
      await db.collection('transactions').insertOne({
        transactionId,
        amount: 25,
        email,
        purpose: 'Charity Role Request',
        date: new Date(),
        status: 'Pending'
      });

      res.json({ message: 'Request submitted successfully.' });
    });

// ✅ Charity Dashboard Routes
// For CharityProfile.jsx
app.get('/charity/profile', async (req, res) => {
  const email = req.query.email;
  const user = await charityRequestsCollection.findOne({ email });
  if (!user) return res.status(404).send({ message: 'Charity user not found' });

  res.send({
    name: user.name,
    image: user.image,
    role: user.role,
    mission: user.mission || '',
    contact: user.contact || '',
  });
});

// 📝 [2] GET My Requests
// For MyRequests.jsx
/* app.get('/charityRequests', async (req, res) => {
  const email = req.query.email;
  const requests = await charityRequestsCollection
    .find({ email })
    .toArray();
  res.send(requests);
}); */

// 📝 [3] DELETE My Request by ID (Cancel Request)
// For MyRequests.jsx cancel button
/* app.delete('/charityRequests/:id', async (req, res) => {
  const id = req.params.id;
  const result = await charityRequestsCollection.deleteOne({ _id: new ObjectId(id) });
  res.send(result);
}); */

// 📝 [4] GET My Pickups (Accepted requests assigned to charity)
// For MyPickups.jsx
app.get('/charityPickups', async (req, res) => {
  const email = req.query.email;
  const pickups = await 
    db.collection('charityPickups').find({ charityEmail:email})
    .toArray();
      const ids= pickups.map((d) => d.donationId.toString());
      const donations = await donationsCollection.find({ _id: { $in: ids.map(id => new ObjectId(id)) } }).toArray();
      const marge= pickups.map((request) => {
      const donation = donations.find(d => d._id.toString() === request.donationId.toString());
        return {  
          ...donation,...request
        };
      });
      res.send(marge);
});

app.put('/charityPickups', async (req, res) => {
  const pickups = await charityRequestsCollection
    .findOne({ charityEmail:req.body.charityEmail,donationId:req.body.donationId, status: 'accepted' })
    if (!pickups) {
      return res.status(404).send({ message: "You are  not accepted for request donation" });
    }
   const result = await db.collection('charityPickups').insertOne({ ...req.body, status: 'assigned' }); 
   res.send(result);
});

// 📝 [5] PATCH Confirm Pickup (update status to Picked Up)
app.patch('/charityPickups/:id/pickup', verifyJWT, async (req, res) => {

  const id = req.params.id;
  const result = await db.collection('charityPickups').updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: 'pickedup', pickedUpAt: new Date() } }
  );
  res.send(result);
});

// 📝 [6] GET Received Donations
// For ReceivedDonations.jsx (picked up donations)
app.get('/received-donations', async (req, res) => {
  const email = req.query.email;
  const pickups = await db.collection('charityPickups')
    .find({ charityEmail:email, status: 'pickedup' })
    .toArray();
     const ids= pickups.map((d) => d.donationId.toString());
      const donations = await donationsCollection.find({ _id: { $in: ids.map(id => new ObjectId(id)) } }).toArray();
      const marge= pickups.map((request) => {
      const donation = donations.find(d => d._id.toString() === request.donationId.toString());
        return {  
          ...donation,...request
        };
      });
      res.send(marge);
});

// 📝 [7] POST Add Review for Received Donation (optional)
// For ReceivedDonations.jsx review modal submit
app.post('/receivedDonations/:id/review', async (req, res) => {
  const id = req.params.id;
  const { review, rating } = req.body;

  const result = await charityRequestsCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { review, rating } }
  );
  res.send(result);
});


// ✅✅✅ START: Added User Dashboard Routes
// 🔥 Charity Role Request APIs
// [1] Check if user has pending/approved role request
app.get("/charityRoleRequest/check", async (req, res) => {
  const email = req.query.email;
  if (!email) return res.status(400).json({ message: "Email is required" });

  const existing = await charityRequestsCollection.findOne({
    email,
    status: { $in: ["Pending", "Approved"] },
  });

  res.send({ hasRequest: !!existing });
});

// [2] Create charity role request + save transaction
app.post("/charityRoleRequest", async (req, res) => {
  const { email, organizationName, mission, transactionId, amount } = req.body;

  if (!email || !organizationName || !mission || !transactionId || !amount) {
    return res.status(400).json({ message: "Missing required fields" });
  }

  const existing = await charityRequestsCollection.findOne({
    email,
    status: { $in: ["Pending", "Approved"] },
  });

  if (existing) {
    return res
      .status(400)
      .json({ message: "You already have a pending or approved request." });
  }

  // Insert charity role request
  const newRequest = {
    email,
    organizationName,
    mission,
    transactionId,
    status: "Pending",
    date: new Date(),
  };
  await charityRequestsCollection.insertOne(newRequest);

  // Save transaction
  await transactions.insertOne({
    transactionId,
    amount,
    email,
    purpose: "Charity Role Request",
    date: new Date(),
    status: "Pending",
  });

  res.json({ message: "Request submitted successfully." });
});

// 🔥 Favorites APIs
// [1] Get all favorites for a user
app.get("/favorites", async (req, res) => {
  const email = req.query.email;
  if (!email) return res.status(400).json({ message: "Email required" });

  const favorite = await favoritesCollection.find({ userEmail: email }).toArray();
  if (!favorite) return res.status(404).json({ message: "No favorites found" });
  const idList = favorite.map(f => new ObjectId(f.donationId));
  const donations = await donationsCollection.find({ _id: { $in: idList} }).toArray();
  if (!donations) return res.status(404).json({ message: "Your favorite donations may be deleted by creator " });
  res.send(donations);
});

// [2] Add donation to favorites
app.post("/favorites", async (req, res) => {
  const { userEmail, donationId, donationTitle } = req.body;

  const exists = await favoritesCollection.findOne({ userEmail, donationId });
  if (exists) {
    return res.status(409).json({ message: "Already in favorites" });
  }

  const result = await favoritesCollection.insertOne({
    userEmail,
    donationId,
    donationTitle,
    createdAt: new Date(),
  });
  res.status(201).json(result);
});

// [3] Remove favorite by ID
app.delete("/favorites/:id/:email", async (req, res) => {

  const {id , email} = req.params;
  console.log("Received request to delete favorite with ID:", id, "and email:", email);
  
  if (!id || !email) {
    return res.status(400).json({ message: "ID and email are required" }); 
  } 
  const result = await favoritesCollection.deleteOne({ donationId: id.toString(), userEmail: email });
  res.send(result);
});
// 🔥 My Reviews APIs

app.post("/reviews", async (req, res) => {
  const { reviewerEmail, donationId, description,reviewerName, rating } = req.body; 
  console.log("Received review data:", req.body);
  
  if (!reviewerEmail || !donationId || !description || !rating || !reviewerName) {
    return res.status(400).json({ message: "All fields are required" });
  }
  const review = {
     reviewerEmail,
    reviewerName,
    donationId, 
    description,
    rating,
    createdAt: new Date(),
  };
  const result = await reviewsCollection.insertOne(review);
  res.status(201).json(result);
});

// [1] Get all reviews by user
app.get("/reviews", async (req, res) => {
  const email = req.query.email;
  if (!email) return res.status(400).json({ message: "Email required" });

  const reviews = await db.collection("reviews").find({reviewerEmail: email }).toArray();
  res.send(reviews);
});

app.get("/reviewsByid/:id", async (req, res) => {
  const id = req.params.id;
  const reviews = await db.collection("reviews").find({donationId:id.toString() }).toArray();
  res.send(reviews);
});



// [2] Delete a review by ID
app.delete("/reviews/:id", async (req, res) => {
  const id = req.params.id;
  const result = await db.collection("reviews").deleteOne({ _id: new ObjectId(id) });
  res.send(result);
});
// 🔥 Transaction History API
// [1] Get all transactions for a user
app.get("/transactions", async (req, res) => {
  const email = req.query.email;
  if (!email) return res.status(400).json({ message: "Email required" });

  try {
    const txns = await paymentsCollection.find({ email }).toArray();
    res.send(txns);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to get transactions" });
  }
});


// ManageRequests.jsx - Donation Request Management
// Admin role 
app.get("/donation-requests", async (req, res) => {
  try {
    const result = await charityRequestsCollection.find().toArray();
    res.send(result);
  } catch (error) {
    console.error("Failed to fetch donation requests:", error);
    res.status(500).send({ message: "Internal Server Error" });
  }
});

app.delete("/donation-requests/:id", async (req, res) => {
  const { id } = req.params;
  const result = await charityRequestsCollection.deleteOne({ _id: new ObjectId(id) });
  res.send(result);
});

app.get('/role-requests', async (req, res) => {
  try {
    const requests = await paymentsCollection.find({
    }).toArray();
    res.send(requests);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to fetch role requests' });
  }
});

// Role Request Managements RoleRequests.jsx
// Approve a request
app.patch("/role-requests/approve/:id", async (req, res) => {
  const { id } = req.params;

  // validate ObjectId
  if (!ObjectId.isValid(id)) {
    return res.status(400).send({ success: false, message: "Invalid ID format" });
  }

  try {
    const result = await paymentsCollection.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          status: "Approved",
          updatedAt: new Date(),
        },
      }
    );

    if (result.modifiedCount > 0) {
      res.send({ success: true, message: "Request approved", modifiedCount: result.modifiedCount });
    } else {
      res.status(404).send({ success: false, message: "Request not found or already approved" });
    }
  } catch (error) {
    console.error("Approve Error:", error);
    res.status(500).send({ success: false, message: "Server error", error: error.message });
  }
});

// Reject a request
app.patch("/role-requests/reject/:id", async (req, res) => {
  const { id } = req.params;

  try {
    const result = await paymentsCollection.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          status: "Rejected",
          updatedAt: new Date(),
        },
      }
    );

    if (result.modifiedCount > 0) {
      res.send({ success: true, message: "Request rejected", modifiedCount: result.modifiedCount });
    } else {
      res.status(404).send({ success: false, message: "Request not found or already rejected" });
    }
  } catch (error) {
    console.error("Reject Error:", error);
    res.status(500).send({ success: false, message: "Server error" });
  }
});


app.patch('/users/:id', async (req, res) => {
  const id = req.params.id;
  const { role, email } = req.body;

  try {
    const filter = { _id: new ObjectId(id) };
    const updateDoc = {
      $set: { role: role },
      $unset: { requestedRole: "" },
    };

    const result = await usersCollection.updateOne(filter, updateDoc);
    res.send(result);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to update user role' });
  }
});


// Donation stats
app.get("/donations_statistics", async (req, res) => {
  try {
    console.log("ncdncdncdlc");
    
    const stats = await donationsCollection.aggregate([
      {
        $group: {
          _id: "$foodType", // Group by type (e.g. "Food", "Clothes")
          count: { $sum: 1 }
        }
      },
      {
        $project: {
          type: "$_id",
          count: 1,
          _id: 0
        }
      }
    ]).toArray();
    console.log(stats);
    

    res.json(stats);
  } catch (error) {
    console.error("❌ Error in donation stats API:", error);
    res.status(500).json({ message: "Server error" });
  }
});


  //  Restaurant role
//   // ✅ Donation Analytics Route
// app.get('/donations', async (req, res) => {
//   const email = req.query.email;

//   // Validate email query param
//   if (!email) {
//     return res.status(400).send({ message: 'Email query parameter is required.' });
//   }

//   try {
//     // Fetch all donations of this user
//     const donations = await donationsCollection.find({ email }).toArray();

//     // Calculate counts
//     const total = donations.length;
//     const available = donations.filter(d => d.status === "Available").length;
//     const picked = donations.filter(d => d.status === "Picked Up").length;

//     // Send response
//     res.send({
//       total,
//       available,
//       picked
//     });

//   } catch (error) {
//     console.error("Error fetching donation stats:", error);
//     res.status(500).send({ message: 'Internal server error' });
//   }
// });


    // await client.connect();
    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    // console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

// Start server
app.listen(port, () => {
  console.log(`FoodBridge server running on port: ${port}`);
});