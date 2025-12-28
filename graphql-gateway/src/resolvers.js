const axios = require('axios');

const resolvers = {
    Query: {
        // Orders from order-service
        orders: async () => {
            try {
                const response = await axios.get('http://order-service:3005/orders');
                return response.data;
            } catch (error) {
                console.error('Error fetching orders:', error.message);
                return [];
            }
        },

        ordersByUser: async (_, { userId }) => {
            try {
                const response = await axios.get(`http://order-service:3005/orders/user/${userId}`);
                return response.data;
            } catch (error) {
                console.error('Error fetching user orders:', error.message);
                return [];
            }
        },

        order: async (_, { id }) => {
            try {
                const response = await axios.get('http://order-service:3005/orders');
                return response.data.find(order => order.id === id) || null;
            } catch (error) {
                console.error('Error fetching order:', error.message);
                return null;
            }
        },

        // Products from catalog-service
        products: async () => {
            try {
                const response = await axios.get('http://catalog-service:3002/products');
                return response.data;
            } catch (error) {
                console.error('Error fetching products:', error.message);
                return [];
            }
        },

        product: async (_, { id }) => {
            try {
                const response = await axios.get(`http://catalog-service:3002/products/${id}`);
                return response.data;
            } catch (error) {
                console.error('Error fetching product:', error.message);
                return null;
            }
        },

        // Combined query - пользовательские заказы с информацией о товарах
        userOrdersWithProducts: async (_, { userId }) => {
            try {
                console.log(`Fetching orders for user: ${userId}`);

                // 1. Получаем заказы пользователя
                const ordersResponse = await axios.get(`http://order-service:3005/orders/user/${userId}`);
                const orders = ordersResponse.data;
                console.log(`Found ${orders.length} orders for user ${userId}`);

                // 2. Для каждого заказа получаем информацию о товарах
                const ordersWithProducts = await Promise.all(
                    orders.map(async (order) => {
                        console.log(`Processing order ${order.id} with ${order.items.length} items`);

                        const itemsWithProducts = await Promise.all(
                            order.items.map(async (item) => {
                                try {
                                    console.log(`Fetching product ${item.productId} for order ${order.id}`);
                                    const productResponse = await axios.get(`http://catalog-service:3002/products/${item.productId}`);
                                    console.log(`Successfully fetched product ${item.productId}`);

                                    return {
                                        ...item,
                                        product: productResponse.data
                                    };
                                } catch (error) {
                                    console.error(`Error fetching product ${item.productId}:`, error.message);
                                    return {
                                        ...item,
                                        product: null
                                    };
                                }
                            })
                        );

                        return {
                            order: {
                                ...order,
                                items: itemsWithProducts
                            },
                            user: {
                                id: userId,
                                name: "Test User",
                                email: `${userId}@example.com`
                            }
                        };
                    })
                );

                console.log(`Successfully processed ${ordersWithProducts.length} orders with products`);
                return ordersWithProducts;
            } catch (error) {
                console.error('Error in userOrdersWithProducts:', error.message);
                return [];
            }
        },

        // Получить все данные сразу
        allData: async () => {
            try {
                const [ordersResponse, productsResponse] = await Promise.all([
                    axios.get('http://order-service:3005/orders'),
                    axios.get('http://catalog-service:3002/products')
                ]);

                return {
                    orders: ordersResponse.data,
                    products: productsResponse.data,
                    users: [
                        { id: '123', name: 'John Doe', email: 'john@example.com' },
                        { id: '456', name: 'Jane Smith', email: 'jane@example.com' }
                    ]
                };
            } catch (error) {
                console.error('Error fetching all data:', error.message);
                return { orders: [], products: [], users: [] };
            }
        }
    },

    Mutation: {
        createOrder: async (_, { input }) => {
            try {
                const response = await axios.post('http://order-service:3005/orders', input);
                return response.data;
            } catch (error) {
                throw new Error(`Error creating order: ${error.message}`);
            }
        },

        updateOrderStatus: async (_, { id, status }) => {
            try {
                // Since we don't have update endpoint, we'll simulate it
                const response = await axios.get('http://order-service:3005/orders');
                const order = response.data.find(o => o.id === id);

                if (!order) {
                    throw new Error(`Order with id ${id} not found`);
                }

                return {
                    ...order,
                    status: status
                };
            } catch (error) {
                throw new Error(`Error updating order: ${error.message}`);
            }
        }
    }
};

module.exports = resolvers;