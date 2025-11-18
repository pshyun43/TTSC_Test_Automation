// const mysql = require('mysql');

// module.exports = {
//   e2e: {
//     setupNodeEvents(on, config) {
//       on('task', {
//         queryDatabase({ query, connectionConfig }) {
//           const connection = mysql.createConnection(connectionConfig);

//           return new Promise((resolve, reject) => {
//             connection.query(query, (error, results) => {
//               if (error) {
//                 reject(error); // 에러 반환
//               } else {
//                 resolve(results); // 결과 반환
//               }
//               connection.end();
//             });
//           });
//         },
//       });

//       return config;
//     },
//   },
// };
